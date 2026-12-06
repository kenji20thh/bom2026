package handlers

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"ffws/internal/repository"

	"github.com/gin-gonic/gin"
)

type RoomFightHandler struct {
	repo *repository.RoomFightRepository
}

func NewRoomFightHandler(repo *repository.RoomFightRepository) *RoomFightHandler {
	return &RoomFightHandler{repo: repo}
}

type fightRequest struct {
	Type string `json:"type" binding:"required,oneof=landing rush last_zone"`
	// For rush fights team_a / team_b are just the two teams; attacker_team_id says who attacked.
	TeamAID        uint  `json:"team_a_id" binding:"required"`
	TeamBID        uint  `json:"team_b_id" binding:"required"`
	AttackerTeamID *uint `json:"attacker_team_id"`
	WinnerTeamID   uint  `json:"winner_team_id" binding:"required"`
}

func (r fightRequest) input() repository.FightInput {
	return repository.FightInput{
		Type: r.Type, TeamAID: r.TeamAID, TeamBID: r.TeamBID,
		AttackerTeamID: r.AttackerTeamID, WinnerTeamID: r.WinnerTeamID,
	}
}

func fightError(c *gin.Context, err error, what string) {
	var resErr *repository.ResultError
	switch {
	case errors.Is(err, repository.ErrRoomNotFound), errors.Is(err, repository.ErrFightNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
	case errors.As(err, &resErr):
		c.JSON(http.StatusBadRequest, gin.H{"error": resErr.Error()})
	default:
		log.Printf("%s failed: %v", what, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to " + what})
	}
}

// List returns every fight saved for a room (public, read-only).
func (h *RoomFightHandler) List(c *gin.Context) {
	roomID, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
		return
	}
	fights, err := h.repo.ListByRoom(uint(roomID))
	if err != nil {
		fightError(c, err, "fetch fights")
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": fights})
}

func (h *RoomFightHandler) Create(c *gin.Context) {
	roomID, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
		return
	}
	var req fightRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	fight, err := h.repo.Create(uint(roomID), req.input())
	if err != nil {
		fightError(c, err, "save fight")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"data": fight})
}

func (h *RoomFightHandler) Update(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid fight id"})
		return
	}
	var req fightRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	fight, err := h.repo.Update(uint(id), req.input())
	if err != nil {
		fightError(c, err, "update fight")
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": fight})
}

func (h *RoomFightHandler) Delete(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid fight id"})
		return
	}
	if err := h.repo.Delete(uint(id)); err != nil {
		fightError(c, err, "delete fight")
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "fight deleted"})
}
