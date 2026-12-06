package repository

import (
	"errors"
	"math"

	"ffws/internal/models"

	"gorm.io/gorm"
)

type TacticalObservationRepository struct {
	db *gorm.DB
}

func NewTacticalObservationRepository(db *gorm.DB) *TacticalObservationRepository {
	return &TacticalObservationRepository{db: db}
}

var ErrTacticalObservationNotFound = errors.New("tactical observation not found")

// TacticalInput is what the admin submits for one observation.
type TacticalInput struct {
	TeamID     uint
	Type       string
	SubType    string   // holding and moving
	ZoneSide   string   // recuperating
	DistanceKM *float64 // see models.TacticalObservation for when it is required
}

func (r *TacticalObservationRepository) ListByRoom(roomID uint) ([]models.TacticalObservation, error) {
	obs := []models.TacticalObservation{}
	err := r.db.Where("room_id = ?", roomID).Order("created_at ASC, id ASC").Find(&obs).Error
	return obs, err
}

func strPtr(s string) *string { return &s }

// normalize validates the rules of the 4 types and returns the fields to store, with the
// fields that do not belong to the type cleared.
func normalize(in TacticalInput) (sub, side *string, dist *float64, err error) {
	if !models.ValidTacticalType(in.Type) {
		return nil, nil, nil, invalidResult("type must be holding, moving, recuperating or eliminated")
	}
	if in.DistanceKM != nil && (math.IsNaN(*in.DistanceKM) || math.IsInf(*in.DistanceKM, 0) || *in.DistanceKM < 0) {
		return nil, nil, nil, invalidResult("distance in KM must be a number of 0 or more")
	}
	needDistance := func(msg string) error {
		if in.DistanceKM == nil {
			return invalidResult("%s", msg)
		}
		return nil
	}

	switch in.Type {
	case models.TacticalHolding:
		if !models.ValidHoldingSubType(in.SubType) {
			return nil, nil, nil, invalidResult("holding position must be very_middle, mid, edge or outside_zone")
		}
		sub = strPtr(in.SubType)
		if in.SubType == models.HoldOutsideZone {
			if err = needDistance("distance in KM is required when holding outside the zone"); err != nil {
				return nil, nil, nil, err
			}
			if *in.DistanceKM <= 0 {
				return nil, nil, nil, invalidResult("distance in KM must be greater than 0 when outside the zone")
			}
			dist = in.DistanceKM
		}

	case models.TacticalMoving:
		if !models.ValidMovingSubType(in.SubType) {
			return nil, nil, nil, invalidResult("moving must be rotating, direct or recuperating")
		}
		sub = strPtr(in.SubType)
		if err = needDistance("distance from the zone in KM is required when moving"); err != nil {
			return nil, nil, nil, err
		}
		dist = in.DistanceKM

	case models.TacticalRecuperating:
		if !models.ValidZoneSide(in.ZoneSide) {
			return nil, nil, nil, invalidResult("pick inside or outside the zone")
		}
		side = strPtr(in.ZoneSide)
		if in.ZoneSide == models.ZoneOutside {
			if err = needDistance("distance from the zone in KM is required when outside the zone"); err != nil {
				return nil, nil, nil, err
			}
			if *in.DistanceKM <= 0 {
				return nil, nil, nil, invalidResult("distance in KM must be greater than 0 when outside the zone")
			}
			dist = in.DistanceKM
		}

	case models.TacticalEliminated:
		// Nothing else is stored: sub_type, zone_side and distance_km stay nil.
	}
	return sub, side, dist, nil
}

// validate checks the observation rules and that the team plays in this room's day and session
// (same rule as room results and fights).
func (r *TacticalObservationRepository) validate(room *models.Room, in TacticalInput) (sub, side *string, dist *float64, err error) {
	if in.TeamID == 0 {
		return nil, nil, nil, invalidResult("team is required")
	}
	if sub, side, dist, err = normalize(in); err != nil {
		return nil, nil, nil, err
	}

	var assigned models.TournamentDayTeam
	err = r.db.Where("tournament_day_id = ? AND team_id = ?", room.TournamentDayID, in.TeamID).First(&assigned).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil, nil, invalidResult("team %d is not assigned to this room's tournament day", in.TeamID)
	}
	if err != nil {
		return nil, nil, nil, err
	}
	teamSession, roomSession := assigned.Session, room.Session
	if teamSession < 1 {
		teamSession = 1
	}
	if roomSession < 1 {
		roomSession = 1
	}
	if teamSession != roomSession {
		return nil, nil, nil, invalidResult("team %d plays in session %d, but room %d is a session %d room", in.TeamID, teamSession, room.RoomNumber, roomSession)
	}
	return sub, side, dist, nil
}

func (r *TacticalObservationRepository) Create(roomID uint, in TacticalInput) (*models.TacticalObservation, error) {
	var room models.Room
	if err := r.db.First(&room, roomID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrRoomNotFound
		}
		return nil, err
	}
	sub, side, dist, err := r.validate(&room, in)
	if err != nil {
		return nil, err
	}
	obs := models.TacticalObservation{
		RoomID: roomID, TeamID: in.TeamID, Type: in.Type,
		SubType: sub, ZoneSide: side, DistanceKM: dist,
	}
	if err := r.db.Create(&obs).Error; err != nil {
		return nil, err
	}
	return &obs, nil
}

// Update corrects an observation (its room never changes; CreatedAt is kept).
func (r *TacticalObservationRepository) Update(id uint, in TacticalInput) (*models.TacticalObservation, error) {
	var obs models.TacticalObservation
	if err := r.db.First(&obs, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrTacticalObservationNotFound
		}
		return nil, err
	}
	var room models.Room
	if err := r.db.First(&room, obs.RoomID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrRoomNotFound
		}
		return nil, err
	}
	sub, side, dist, err := r.validate(&room, in)
	if err != nil {
		return nil, err
	}
	obs.TeamID, obs.Type = in.TeamID, in.Type
	obs.SubType, obs.ZoneSide, obs.DistanceKM = sub, side, dist
	if err := r.db.Save(&obs).Error; err != nil {
		return nil, err
	}
	return &obs, nil
}

func (r *TacticalObservationRepository) Delete(id uint) error {
	res := r.db.Delete(&models.TacticalObservation{}, id)
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrTacticalObservationNotFound
	}
	return nil
}
