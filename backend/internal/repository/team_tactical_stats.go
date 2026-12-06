package repository

import (
	"time"

	"ffws/internal/models"
)

// TeamTacticalStats is a team's mid game position tracking across all rooms: how often it was
// seen holding, moving, recuperating or eliminated, the detail of each type, and the latest observations.
type TeamTacticalStats struct {
	Total        int                  `json:"total"`
	Holding      TacticalHoldingStats `json:"holding"`
	Moving       TacticalMovingStats  `json:"moving"`
	Recuperating TacticalRecupStats   `json:"recuperating"`
	Eliminated   TacticalElimStats    `json:"eliminated"`
	Recent       []TacticalRecent     `json:"recent"`
}

type TacticalHoldingStats struct {
	Count       int `json:"count"`
	VeryMiddle  int `json:"very_middle"`
	Mid         int `json:"mid"`
	Edge        int `json:"edge"`
	OutsideZone int `json:"outside_zone"`
	// AvgOutsideKM is the average distance when holding outside the zone (nil if never).
	AvgOutsideKM *float64 `json:"avg_outside_km"`
}

type TacticalMovingStats struct {
	Count        int      `json:"count"`
	Rotating     int      `json:"rotating"`
	Direct       int      `json:"direct"`
	Recuperating int      `json:"recuperating"`
	AvgDistKM    *float64 `json:"avg_distance_km"` // average distance from the zone
}

type TacticalRecupStats struct {
	Count        int      `json:"count"`
	Inside       int      `json:"inside"`
	Outside      int      `json:"outside"`
	AvgOutsideKM *float64 `json:"avg_outside_km"`
}

type TacticalElimStats struct {
	Count int `json:"count"`
}

// TacticalRecent is one saved observation with where and when it was recorded.
type TacticalRecent struct {
	ID         uint      `json:"id"`
	RoomNumber int       `json:"room_number"`
	DayName    string    `json:"day_name"`
	Type       string    `json:"type"`
	SubType    *string   `json:"sub_type"`
	ZoneSide   *string   `json:"zone_side"`
	DistanceKM *float64  `json:"distance_km"`
	CreatedAt  time.Time `json:"created_at"`
}

const tacticalRecentLimit = 10

type kmAvg struct {
	sum float64
	n   int
}

func (a *kmAvg) add(v *float64) {
	if v != nil {
		a.sum += *v
		a.n++
	}
}

func (a kmAvg) avg() *float64 {
	if a.n == 0 {
		return nil
	}
	v := a.sum / float64(a.n)
	return &v
}

func (r *TeamStatsRepository) tacticalStats(teamID uint) (TeamTacticalStats, error) {
	var rows []TacticalRecent
	err := r.db.Raw(`
		SELECT t.id, r.room_number, d.name AS day_name, t.type, t.sub_type, t.zone_side,
		       t.distance_km, t.created_at
		FROM tactical_observations t
		JOIN rooms r ON r.id = t.room_id
		JOIN tournament_days d ON d.id = r.tournament_day_id
		WHERE t.team_id = ?
		ORDER BY t.created_at DESC, t.id DESC
	`, teamID).Scan(&rows).Error
	out := TeamTacticalStats{Recent: []TacticalRecent{}}
	if err != nil {
		return out, err
	}

	var holdKM, moveKM, recupKM kmAvg
	for _, o := range rows {
		sub := ""
		if o.SubType != nil {
			sub = *o.SubType
		}
		side := ""
		if o.ZoneSide != nil {
			side = *o.ZoneSide
		}
		out.Total++
		switch o.Type {
		case models.TacticalHolding:
			out.Holding.Count++
			switch sub {
			case models.HoldVeryMiddle:
				out.Holding.VeryMiddle++
			case models.HoldMid:
				out.Holding.Mid++
			case models.HoldEdge:
				out.Holding.Edge++
			case models.HoldOutsideZone:
				out.Holding.OutsideZone++
				holdKM.add(o.DistanceKM)
			}
		case models.TacticalMoving:
			out.Moving.Count++
			switch sub {
			case models.MoveRotating:
				out.Moving.Rotating++
			case models.MoveDirect:
				out.Moving.Direct++
			case models.MoveRecuperating:
				out.Moving.Recuperating++
			}
			moveKM.add(o.DistanceKM)
		case models.TacticalRecuperating:
			out.Recuperating.Count++
			if side == models.ZoneInside {
				out.Recuperating.Inside++
			} else if side == models.ZoneOutside {
				out.Recuperating.Outside++
				recupKM.add(o.DistanceKM)
			}
		case models.TacticalEliminated:
			out.Eliminated.Count++
		}
	}
	out.Holding.AvgOutsideKM = holdKM.avg()
	out.Moving.AvgDistKM = moveKM.avg()
	out.Recuperating.AvgOutsideKM = recupKM.avg()

	if len(rows) > tacticalRecentLimit {
		rows = rows[:tacticalRecentLimit]
	}
	out.Recent = rows
	return out, nil
}
