package handlers

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
	"strings"

	"ffws/internal/config"
	"ffws/internal/service"

	"github.com/gin-gonic/gin"
)

// AuthHandler is the admin login. There are no public accounts, no registration and no
// Google sign-in: the one admin account lives in the ADMIN_USERNAME / ADMIN_PASSWORD
// environment variables.
type AuthHandler struct {
	cfg *config.Config
}

func NewAuthHandler(cfg *config.Config) *AuthHandler {
	return &AuthHandler{cfg: cfg}
}

type loginRequest struct {
	Username string `json:"username"`
	// Identifier is accepted too so older clients that send it keep working.
	Identifier string `json:"identifier"`
	Password   string `json:"password" binding:"required"`
}

// equal compares two strings in constant time (hashing first so lengths do not leak).
func equal(a, b string) bool {
	ha := sha256.Sum256([]byte(a))
	hb := sha256.Sum256([]byte(b))
	return subtle.ConstantTimeCompare(ha[:], hb[:]) == 1
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "username and password are required"})
		return
	}

	name := strings.TrimSpace(req.Username)
	if name == "" {
		name = strings.TrimSpace(req.Identifier)
	}

	// Evaluate both comparisons so the response time does not reveal which one failed.
	userOK := equal(name, h.cfg.AdminUsername)
	passOK := equal(req.Password, h.cfg.AdminPassword)
	if !userOK || !passOK {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
		return
	}

	token, err := service.GenerateToken(0, h.cfg.AdminUsername, "admin", h.cfg.JWTSecret)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create session"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "role": "admin", "username": h.cfg.AdminUsername})
}
