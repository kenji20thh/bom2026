package models

import "time"

// Fight types. A "rush" fight is one team attacking a team that holds a position: the
// attacker's side is stored in AttackerTeamID, the other team is the defender. In a team's
// stats a rush counts as an "attacking" fight for the attacker and a "defending" fight for
// the defender.
const (
	FightLanding  = "landing"   // 2 teams fight when they first land on the map
	FightRush     = "rush"      // one team rushes a team that is holding position
	FightLastZone = "last_zone" // 4v4 when only 2 teams remain
)

// ValidFightType reports whether t is one of the known fight types.
func ValidFightType(t string) bool {
	return t == FightLanding || t == FightRush || t == FightLastZone
}

// RoomFight is one 4v4 fight between two teams inside a room, and who won it.
type RoomFight struct {
	ID     uint   `gorm:"primaryKey" json:"id"`
	RoomID uint   `gorm:"not null;index" json:"room_id"`
	Type   string `gorm:"not null;index" json:"type"`

	TeamAID uint `gorm:"not null;index" json:"team_a_id"`
	TeamBID uint `gorm:"not null;index" json:"team_b_id"`
	// AttackerTeamID is only set for rush fights (it is TeamAID or TeamBID).
	AttackerTeamID *uint `json:"attacker_team_id"`
	WinnerTeamID   uint  `gorm:"not null" json:"winner_team_id"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Room Room `gorm:"foreignKey:RoomID" json:"-"`
}
