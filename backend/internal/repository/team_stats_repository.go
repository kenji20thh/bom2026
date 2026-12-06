package repository

import (
	"ffws/internal/models"
	"ffws/internal/service"

	"gorm.io/gorm"
)

type TeamStatsRepository struct {
	db *gorm.DB
}

func NewTeamStatsRepository(db *gorm.DB) *TeamStatsRepository {
	return &TeamStatsRepository{db: db}
}

func (r *TeamStatsRepository) GetProfile(teamID uint) (*TeamProfile, error) {
	var team struct {
		ID      uint
		Name    string
		Tag     string
		LogoURL string
		Region  string
		Country string
	}
	if err := r.db.Raw(`SELECT id, name, tag, logo_url, region, country FROM teams WHERE id = ?`, teamID).
		Scan(&team).Error; err != nil {
		return nil, err
	}
	if team.ID == 0 {
		return nil, gorm.ErrRecordNotFound
	}

	profile := &TeamProfile{
		Team: TeamProfileTeam{
			ID: team.ID, Name: team.Name, Tag: team.Tag,
			LogoURL: team.LogoURL, Region: team.Region, Country: team.Country,
		},
		Players: []TeamPlayerStats{},
		Rooms:   []TeamRoomHistory{},
		Maps:    []TeamMapStats{},

		WeaponCategories: []TeamWeaponCategoryStat{},
	}

	// 4v4 fight stats are an extra: if they cannot be loaded the profile still works.
	if f, ferr := r.fightStats(teamID); ferr == nil {
		profile.Fights = f
	}

	// Tactical tracking is an extra too: if it cannot be loaded the profile still works.
	profile.Tactical = TeamTacticalStats{Recent: []TacticalRecent{}}
	if t, terr := r.tacticalStats(teamID); terr == nil {
		profile.Tactical = t
	}

	var players []struct {
		ID        uint
		IGN       string
		Role      string
		IsCaptain bool
		PhotoURL  string
		Country   string
	}
	if err := r.db.Raw(`SELECT id, ign, role, is_captain, photo_url, country FROM players WHERE team_id = ? ORDER BY id ASC`, teamID).
		Scan(&players).Error; err != nil {
		return nil, err
	}

	// A team with no players yet has nothing to compute — return a clean empty
	// profile instead of continuing into logic that assumes at least one player.
	if len(players) == 0 {
		return profile, nil
	}

	teamTotalKills := 0
	playerKills := map[uint]int{}
	playerRooms := map[uint]int{}

	for _, p := range players {
		var kills int
		r.db.Raw(`SELECT COALESCE(SUM(kills),0) FROM player_room_stats WHERE player_id = ?`, p.ID).Scan(&kills)
		var rooms int
		r.db.Raw(`SELECT COUNT(DISTINCT room_id) FROM player_room_stats WHERE player_id = ?`, p.ID).Scan(&rooms)
		playerKills[p.ID] = kills
		playerRooms[p.ID] = rooms
		teamTotalKills += kills
	}

	for _, p := range players {
		participation := 0.0
		if teamTotalKills > 0 {
			participation = float64(playerKills[p.ID]) / float64(teamTotalKills) * 100
		}
		profile.Players = append(profile.Players, TeamPlayerStats{
			PlayerID: p.ID, IGN: p.IGN, Role: p.Role, IsCaptain: p.IsCaptain, PhotoURL: p.PhotoURL, Country: p.Country,
			TotalKills: playerKills[p.ID], RoomsPlayed: playerRooms[p.ID], KillParticipation: participation,
		})
	}

	var rooms []struct {
		RoomID     uint
		RoomNumber int
		MapName    string
		DayName    string
		Placement  int
		SurvivalSeconds int
	}
	if err := r.db.Raw(`
		SELECT r.id AS room_id, r.room_number, r.map_name, td.name AS day_name, rtr.placement, rtr.survival_seconds
		FROM room_team_results rtr
		JOIN rooms r ON r.id = rtr.room_id
		JOIN tournament_days td ON td.id = r.tournament_day_id
		WHERE rtr.team_id = ?
		ORDER BY td.day_order ASC, r.room_number ASC
	`, teamID).Scan(&rooms).Error; err != nil {
		return nil, err
	}

	mapAgg := map[string]*TeamMapStats{}
	placementSum := 0
	booyahs := 0
	// Survival averages only count rooms where a survival time was entered (> 0),
	// so rooms saved before this stat existed don't drag the average down.
	survivalSum, survivalCount := 0, 0

	for _, rm := range rooms {
		var teamKills int
		r.db.Raw(`SELECT COALESCE(SUM(kills),0) FROM player_room_stats WHERE room_id = ? AND team_id = ?`, rm.RoomID, teamID).
			Scan(&teamKills)

		placementPts := service.PlacementPoints(rm.Placement)
		profile.Rooms = append(profile.Rooms, TeamRoomHistory{
			RoomID: rm.RoomID, RoomNumber: rm.RoomNumber, MapName: rm.MapName, DayName: rm.DayName,
			Placement: rm.Placement, SurvivalSeconds: rm.SurvivalSeconds, TeamKills: teamKills, PlacementPoints: placementPts,
			TotalPoints: placementPts + teamKills,
		})

		placementSum += rm.Placement
		if rm.Placement == 1 {
			booyahs++
		}
		if rm.SurvivalSeconds > 0 {
			survivalSum += rm.SurvivalSeconds
			survivalCount++
		}

		mapName := rm.MapName
		if mapName == "" {
			mapName = "Unknown"
		}
		agg, ok := mapAgg[mapName]
		if !ok {
			agg = &TeamMapStats{MapName: mapName}
			mapAgg[mapName] = agg
		}
		agg.RoomsPlayed++
		agg.TotalKills += teamKills
		agg.PlacementSum += rm.Placement
		if rm.SurvivalSeconds > 0 {
			agg.SurvivalSum += rm.SurvivalSeconds
			agg.SurvivalCount++
		}
		if rm.Placement == 1 {
			agg.Booyahs++
		}
	}

	for _, m := range mapAgg {
		if m.RoomsPlayed > 0 {
			m.AveragePlacement = float64(m.PlacementSum) / float64(m.RoomsPlayed)
		}
		if m.SurvivalCount > 0 {
			m.AverageSurvivalSeconds = float64(m.SurvivalSum) / float64(m.SurvivalCount)
		}
		profile.Maps = append(profile.Maps, *m)
	}

	profile.Overall.TotalKills = teamTotalKills
	profile.Overall.RoomsPlayed = len(rooms)
	if len(rooms) > 0 {
		profile.Overall.KillsPerRoom = float64(teamTotalKills) / float64(len(rooms))
		profile.Overall.AveragePlacement = float64(placementSum) / float64(len(rooms))
	}
	profile.Overall.Booyahs = booyahs
	if survivalCount > 0 {
		profile.Overall.AverageSurvivalSeconds = float64(survivalSum) / float64(survivalCount)
	}

	// Weapon categories are an extra: if they cannot be loaded the profile still works.
	if cats, cerr := r.weaponCategories(teamID); cerr == nil && cats != nil {
		profile.WeaponCategories = cats
	}

	return profile, nil
}

// weaponCategories adds up the weapon kills of every player on the team and groups
// them by weapon category (AR, SMG, Sniper...). Percentage is each category's share
// of all the weapon kills recorded for the team, so the shares always add up to 100.
// A weapon with no category is counted under "Other".
func (r *TeamStatsRepository) weaponCategories(teamID uint) ([]TeamWeaponCategoryStat, error) {
	var rows []TeamWeaponCategoryStat
	err := r.db.Raw(`
		SELECT COALESCE(NULLIF(TRIM(w.category), ''), 'Other') AS category,
		       SUM(pwk.kills) AS kills
		FROM player_weapon_kills pwk
		JOIN weapons w ON w.id = pwk.weapon_id
		JOIN players p ON p.id = pwk.player_id
		WHERE p.team_id = ? AND pwk.kills > 0
		GROUP BY COALESCE(NULLIF(TRIM(w.category), ''), 'Other')
		ORDER BY kills DESC, category ASC
	`, teamID).Scan(&rows).Error
	if err != nil {
		return nil, err
	}

	total := 0
	for _, c := range rows {
		total += c.Kills
	}
	if total == 0 {
		return []TeamWeaponCategoryStat{}, nil
	}
	for i := range rows {
		rows[i].Percentage = float64(rows[i].Kills) / float64(total) * 100
	}
	return rows, nil
}

// fightStats adds up the team's 4v4 fights by type. A rush fight counts as "attacking" for
// the team that attacked and "defending" for the other one. Fights of deleted rooms are ignored.
func (r *TeamStatsRepository) fightStats(teamID uint) (TeamFightStats, error) {
	var rows []struct {
		Type           string
		AttackerTeamID *uint
		WinnerTeamID   uint
	}
	err := r.db.Raw(`
		SELECT rf.type, rf.attacker_team_id, rf.winner_team_id
		FROM room_fights rf
		JOIN rooms r ON r.id = rf.room_id
		WHERE rf.team_a_id = ? OR rf.team_b_id = ?
	`, teamID, teamID).Scan(&rows).Error
	if err != nil {
		return TeamFightStats{}, err
	}

	var out TeamFightStats
	add := func(c *FightRecord, won bool) {
		c.Played++
		if won {
			c.Wins++
		} else {
			c.Losses++
		}
	}
	for _, f := range rows {
		won := f.WinnerTeamID == teamID
		add(&out.Total, won)
		switch f.Type {
		case models.FightLanding:
			add(&out.Landing, won)
		case models.FightLastZone:
			add(&out.LastZone, won)
		case models.FightRush:
			if f.AttackerTeamID != nil && *f.AttackerTeamID == teamID {
				add(&out.Attacking, won)
			} else {
				add(&out.Defending, won)
			}
		}
	}
	for _, c := range []*FightRecord{&out.Total, &out.Landing, &out.Defending, &out.Attacking, &out.LastZone} {
		if c.Played > 0 {
			c.WinRate = float64(c.Wins) / float64(c.Played) * 100
		}
	}
	return out, nil
}

// FightRecord is a team's record in one kind of 4v4 fight.
type FightRecord struct {
	Played  int     `json:"played"`
	Wins    int     `json:"wins"`
	Losses  int     `json:"losses"`
	WinRate float64 `json:"win_rate"` // 0-100, 0 when no fights were played
}

// TeamFightStats is the team's 4v4 fight record, overall and by type.
type TeamFightStats struct {
	Total     FightRecord `json:"total"`
	Landing   FightRecord `json:"landing"`
	Defending FightRecord `json:"defending"`
	Attacking FightRecord `json:"attacking"`
	LastZone  FightRecord `json:"last_zone"`
}

type TeamProfile struct {
	Team    TeamProfileTeam   `json:"team"`
	Overall TeamOverallStats  `json:"overall"`
	Players []TeamPlayerStats `json:"players"`
	Rooms   []TeamRoomHistory `json:"rooms"`
	Maps    []TeamMapStats    `json:"maps"`

	// Kills split by weapon category (empty until weapon kills are entered).
	WeaponCategories []TeamWeaponCategoryStat `json:"weapon_categories"`

	// 4v4 fight record (all zeros until fights are entered in the admin panel).
	Fights TeamFightStats `json:"fights"`

	// Mid game position tracking (empty until observations are entered in the admin panel).
	Tactical TeamTacticalStats `json:"tactical"`
}

// TeamWeaponCategoryStat is how many of the team's weapon kills came from one category.
type TeamWeaponCategoryStat struct {
	Category   string  `json:"category"`
	Kills      int     `json:"kills"`
	Percentage float64 `json:"percentage"` // share of the kills recorded with weapons, 0-100
}

type TeamProfileTeam struct {
	ID      uint   `json:"id"`
	Name    string `json:"name"`
	Tag     string `json:"tag"`
	LogoURL string `json:"logo_url"`
	Region  string `json:"region"`
	Country string `json:"country"`
}

type TeamOverallStats struct {
	TotalKills       int     `json:"total_kills"`
	RoomsPlayed      int     `json:"rooms_played"`
	KillsPerRoom     float64 `json:"kills_per_room"`
	AveragePlacement float64 `json:"average_placement"`
	Booyahs          int     `json:"booyahs"`
	// Average survival time in seconds over the rooms that have one entered (0 = no data).
	AverageSurvivalSeconds float64 `json:"average_survival_seconds"`
}

type TeamPlayerStats struct {
	PlayerID          uint    `json:"player_id"`
	IGN               string  `json:"ign"`
	Role              string  `json:"role"`
	IsCaptain         bool    `json:"is_captain"`
	PhotoURL          string  `json:"photo_url"`
	Country           string  `json:"country"`
	TotalKills        int     `json:"total_kills"`
	RoomsPlayed       int     `json:"rooms_played"`
	KillParticipation float64 `json:"kill_participation"`
}

type TeamRoomHistory struct {
	RoomID          uint   `json:"room_id"`
	RoomNumber      int    `json:"room_number"`
	MapName         string `json:"map_name"`
	DayName         string `json:"day_name"`
	Placement       int    `json:"placement"`
	SurvivalSeconds int    `json:"survival_seconds"`
	TeamKills       int    `json:"team_kills"`
	PlacementPoints int    `json:"placement_points"`
	TotalPoints     int    `json:"total_points"`
}

type TeamMapStats struct {
	MapName          string  `json:"map_name"`
	RoomsPlayed      int     `json:"rooms_played"`
	TotalKills       int     `json:"total_kills"`
	AveragePlacement float64 `json:"average_placement"`
	Booyahs          int     `json:"booyahs"`
	// Average survival time in seconds over this map's rooms that have one entered (0 = no data).
	AverageSurvivalSeconds float64 `json:"average_survival_seconds"`
	PlacementSum     int     `json:"-"`
	SurvivalSum      int     `json:"-"`
	SurvivalCount    int     `json:"-"`
}
