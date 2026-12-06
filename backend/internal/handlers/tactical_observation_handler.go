package handlers

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"ffws/internal/repository"

	"github.com/gin-gonic/gin"
)

type TacticalObservationHandler struct {
	repo *repository.TacticalObservationRepository
}

func NewTacticalObservationHandler(repo *repository.TacticalObservationRepository) *TacticalObservationHandler {
	return &TacticalObservationHandler{repo: repo}
}

// The 4 main types and their rules are enforced in the repository.
type tacticalRequest struct {
	TeamID     uint     `json:"team_id" binding:"required"`
	Type       string   `json:"type" binding:"required,oneof=holding moving recuperating eliminated"`
	SubType    string   `json:"sub_type"`
	ZoneSide   string   `json:"zone_side"`
	DistanceKM *float64 `json:"distance_km"`
}

func (r tacticalRequest) input() repository.TacticalInput {
	return repository.TacticalInput{
		TeamID: r.TeamID, Type: r.Type, SubType: r.SubType,
		ZoneSide: r.ZoneSide, DistanceKM: r.DistanceKM,
	}
}

func tacticalError(c *gin.Context, err error, what string) {
	var resErr *repository.ResultError
	switch {
	case errors.Is(err, repository.ErrRoomNotFound), errors.Is(err, repository.ErrTacticalObservationNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
	case errors.As(err, &resErr):
		c.JSON(http.StatusBadRequest, gin.H{"error": resErr.Error()})
	default:
		log.Printf("%s failed: %v", what, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to " + what})
	}
}

func (h *TacticalObservationHandler) List(c *gin.Context) {
	roomID, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
		return
	}
	obs, err := h.repo.ListByRoom(uint(roomID))
	if err != nil {
		tacticalError(c, err, "fetch tactical observations")
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": obs})
}

func (h *TacticalObservationHandler) Create(c *gin.Context) {
	roomID, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid room id"})
		return
	}
	var req tacticalRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	obs, err := h.repo.Create(uint(roomID), req.input())
	if err != nil {
		tacticalError(c, err, "save tactical observation")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"data": obs})
}

func (h *TacticalObservationHandler) Update(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid observation id"})
		return
	}
	var req tacticalRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	obs, err := h.repo.Update(uint(id), req.input())
	if err != nil {
		tacticalError(c, err, "update tactical observation")
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": obs})
}

func (h *TacticalObservationHandler) Delete(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid observation id"})
		return
	}
	if err := h.repo.Delete(uint(id)); err != nil {
		tacticalError(c, err, "delete tactical observation")
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "tactical observation deleted"})
}
