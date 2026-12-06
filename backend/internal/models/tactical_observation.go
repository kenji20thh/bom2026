package models

import "time"

// Mid game position: exactly 4 main types.
const (
	TacticalHolding      = "holding"      // team is holding a position
	TacticalMoving       = "moving"       // team is on the move
	TacticalRecuperating = "recuperating" // team died and is looting again from zero
	TacticalEliminated   = "eliminated"   // team is out of the game (no sub-type, no distance)
)

// Sub-types of HOLDING.
const (
	HoldVeryMiddle  = "very_middle"
	HoldMid         = "mid"
	HoldEdge        = "edge"
	HoldOutsideZone = "outside_zone" // requires a distance in KM
)

// Sub-types of MOVING.
const (
	MoveRotating     = "rotating"
	MoveDirect       = "direct"
	MoveRecuperating = "recuperating"
)

// Zone side of a RECUPERATING observation.
const (
	ZoneInside  = "inside"
	ZoneOutside = "outside" // requires a distance in KM
)

func ValidTacticalType(t string) bool {
	return t == TacticalHolding || t == TacticalMoving || t == TacticalRecuperating || t == TacticalEliminated
}

func ValidHoldingSubType(s string) bool {
	return s == HoldVeryMiddle || s == HoldMid || s == HoldEdge || s == HoldOutsideZone
}

func ValidMovingSubType(s string) bool {
	return s == MoveRotating || s == MoveDirect || s == MoveRecuperating
}

func ValidZoneSide(s string) bool { return s == ZoneInside || s == ZoneOutside }

// TacticalObservation is one mid game position observation of a team inside a room.
//
//   - holding:      SubType is very_middle / mid / edge / outside_zone; DistanceKM is required
//     (and only stored) when SubType is outside_zone.
//   - moving:       SubType is rotating / direct / recuperating; DistanceKM (how far the team is
//     from the zone) is always required.
//   - recuperating: ZoneSide is inside / outside; DistanceKM is required (and only stored) when
//     ZoneSide is outside.
//   - eliminated:   the team is out of the game; SubType, ZoneSide and DistanceKM are not stored.
type TacticalObservation struct {
	ID     uint `gorm:"primaryKey" json:"id"`
	RoomID uint `gorm:"not null;index" json:"room_id"`
	TeamID uint `gorm:"not null;index" json:"team_id"`

	Type       string   `gorm:"not null;index" json:"type"`
	SubType    *string  `json:"sub_type"`
	ZoneSide   *string  `json:"zone_side"`
	DistanceKM *float64 `json:"distance_km"`

	// CreatedAt is when the observation was recorded; UpdatedAt changes when it is corrected.
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Room Room `gorm:"foreignKey:RoomID" json:"-"`
}
