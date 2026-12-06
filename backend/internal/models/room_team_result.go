package models

type RoomTeamResult struct {
	ID        uint `gorm:"primaryKey" json:"id"`
	RoomID    uint `gorm:"not null;index" json:"room_id"`
	TeamID    uint `gorm:"not null;index" json:"team_id"`
	Placement int  `gorm:"not null" json:"placement"`
	// SurvivalSeconds is how long the team survived in the room, in seconds (0 = not entered).
	SurvivalSeconds int `gorm:"not null;default:0" json:"survival_seconds"`

	Room Room `gorm:"foreignKey:RoomID" json:"-"`
	Team Team `gorm:"foreignKey:TeamID" json:"team"`
}
