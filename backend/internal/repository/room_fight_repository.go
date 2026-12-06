package repository

import (
	"errors"

	"ffws/internal/models"

	"gorm.io/gorm"
)

type RoomFightRepository struct {
	db *gorm.DB
}

func NewRoomFightRepository(db *gorm.DB) *RoomFightRepository {
	return &RoomFightRepository{db: db}
}

var ErrFightNotFound = errors.New("fight not found")

// FightInput is what the admin submits for one fight.
type FightInput struct {
	Type           string
	TeamAID        uint
	TeamBID        uint
	AttackerTeamID *uint // rush fights only
	WinnerTeamID   uint
}

func (r *RoomFightRepository) ListByRoom(roomID uint) ([]models.RoomFight, error) {
	fights := []models.RoomFight{}
	err := r.db.Where("room_id = ?", roomID).Order("id ASC").Find(&fights).Error
	return fights, err
}

// validate checks a fight against the room: known type, two different teams that both play
// in this room's day and session, a winner among the two, and an attacker for rush fights.
func (r *RoomFightRepository) validate(room *models.Room, in *FightInput) error {
	if !models.ValidFightType(in.Type) {
		return invalidResult("fight type must be landing, rush or last_zone")
	}
	if in.TeamAID == 0 || in.TeamBID == 0 {
		return invalidResult("both teams are required")
	}
	if in.TeamAID == in.TeamBID {
		return invalidResult("a team cannot fight itself")
	}
	if in.WinnerTeamID != in.TeamAID && in.WinnerTeamID != in.TeamBID {
		return invalidResult("the winner must be one of the two teams")
	}

	if in.Type == models.FightRush {
		if in.AttackerTeamID == nil || (*in.AttackerTeamID != in.TeamAID && *in.AttackerTeamID != in.TeamBID) {
			return invalidResult("pick which of the two teams was attacking")
		}
	} else {
		in.AttackerTeamID = nil // only rush fights have an attacker
	}

	// Same rule as room results: both teams must play in this room's day AND session.
	var assigned []models.TournamentDayTeam
	if err := r.db.
		Where("tournament_day_id = ? AND team_id IN ?", room.TournamentDayID, []uint{in.TeamAID, in.TeamBID}).
		Find(&assigned).Error; err != nil {
		return err
	}
	sessionOf := map[uint]int{}
	for _, a := range assigned {
		s := a.Session
		if s < 1 {
			s = 1
		}
		sessionOf[a.TeamID] = s
	}
	roomSession := room.Session
	if roomSession < 1 {
		roomSession = 1
	}
	for _, id := range []uint{in.TeamAID, in.TeamBID} {
		s, ok := sessionOf[id]
		if !ok {
			return invalidResult("team %d is not assigned to this room's tournament day", id)
		}
		if s != roomSession {
			return invalidResult("team %d plays in session %d, but room %d is a session %d room", id, s, room.RoomNumber, roomSession)
		}
	}
	return nil
}

func (r *RoomFightRepository) Create(roomID uint, in FightInput) (*models.RoomFight, error) {
	var room models.Room
	if err := r.db.First(&room, roomID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrRoomNotFound
		}
		return nil, err
	}
	if err := r.validate(&room, &in); err != nil {
		return nil, err
	}
	fight := models.RoomFight{
		RoomID: roomID, Type: in.Type,
		TeamAID: in.TeamAID, TeamBID: in.TeamBID,
		AttackerTeamID: in.AttackerTeamID, WinnerTeamID: in.WinnerTeamID,
	}
	if err := r.db.Create(&fight).Error; err != nil {
		return nil, err
	}
	return &fight, nil
}

// Update replaces a fight's details (the room it belongs to never changes).
func (r *RoomFightRepository) Update(id uint, in FightInput) (*models.RoomFight, error) {
	var fight models.RoomFight
	if err := r.db.First(&fight, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrFightNotFound
		}
		return nil, err
	}
	var room models.Room
	if err := r.db.First(&room, fight.RoomID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrRoomNotFound
		}
		return nil, err
	}
	if err := r.validate(&room, &in); err != nil {
		return nil, err
	}
	fight.Type = in.Type
	fight.TeamAID = in.TeamAID
	fight.TeamBID = in.TeamBID
	fight.AttackerTeamID = in.AttackerTeamID
	fight.WinnerTeamID = in.WinnerTeamID
	if err := r.db.Save(&fight).Error; err != nil {
		return nil, err
	}
	return &fight, nil
}

func (r *RoomFightRepository) Delete(id uint) error {
	res := r.db.Delete(&models.RoomFight{}, id)
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrFightNotFound
	}
	return nil
}
