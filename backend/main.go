package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"ffws/internal/config"
	"ffws/internal/db"
	"ffws/internal/handlers"
	"ffws/internal/middleware"
	"ffws/internal/models"
	"ffws/internal/repository"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"
)

func main() {
	cfg := config.Load()
	database := db.Connect(cfg)

	sqlDB, err := database.DB()
	if err != nil {
		log.Fatalf("failed to get database connection: %v", err)
	}

	// The connection pool size is configured in db.Connect (DB_MAX_OPEN_CONNS).
	// Note: this SET only applies to the one connection that runs it. That is fine as long as
	// your database user's default search_path already includes "public".
	if _, err := sqlDB.Exec("SET search_path TO public"); err != nil {
		log.Fatalf("failed to set database schema: %v", err)
	}

	if err := database.AutoMigrate(
		&models.Tournament{},
		&models.Team{},
		&models.Player{},
		&models.Weapon{},
		&models.PlayerWeaponKill{},
		&models.PlayerHeadshot{},
		&models.PlayerCharacter{},
		&models.TeamStaff{},
		&models.TournamentDay{},
		&models.TournamentDayTeam{},
		&models.Room{},
		&models.RoomTeamResult{},
		&models.RoomFight{},
		&models.TacticalObservation{},
		&models.PlayerRoomStat{},
		&models.TeamPenalty{},
	); err != nil {
		log.Fatalf("failed to migrate database: %v", err)
	}

	// One-off backfill for rooms created before rooms had a session: on days that have two
	// lobbies, rooms numbered above 6 (7-12) are the second lobby's. Idempotent: it only
	// touches rooms still on the default session 1.
	if err := database.Exec(`
		UPDATE rooms SET session = 2
		WHERE session = 1 AND room_number > 6
		  AND tournament_day_id IN (SELECT tournament_day_id FROM tournament_day_teams WHERE session >= 2)
	`).Error; err != nil {
		log.Printf("room session backfill skipped: %v", err)
	}

	if cfg.Environment == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	// gin.New instead of gin.Default so we control the logger (no log spam from health checks)
	// and answer a panic with a clean JSON 500. A panic in one request never takes the server down.
	router := gin.New()
	router.Use(
		gin.LoggerWithConfig(gin.LoggerConfig{SkipPaths: []string{"/health", "/ready"}}),
		gin.CustomRecovery(func(c *gin.Context, recovered any) {
			log.Printf("panic recovered: %v", recovered)
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "internal server error"})
		}),
	)

	// Only believe X-Forwarded-For from proxies you list in TRUSTED_PROXIES; otherwise anyone
	// could fake their IP and dodge the rate limiter.
	if err := router.SetTrustedProxies(cfg.TrustedProxies); err != nil {
		log.Fatalf("invalid TRUSTED_PROXIES: %v", err)
	}
	if len(cfg.TrustedProxies) == 0 && cfg.Environment == "production" {
		log.Println("WARNING: TRUSTED_PROXIES is empty. If this API runs behind a reverse proxy / platform load balancer, " +
			"every visitor looks like the same IP and the rate limiters will block real users together. Set TRUSTED_PROXIES.")
	}

	router.Use(cors.New(cors.Config{
		AllowOrigins:     cfg.AllowedOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour, // browsers remember the preflight, so far fewer OPTIONS requests
	}))

	// Health probes are registered BEFORE the protection middleware below, so they are never
	// rate limited or shed while the server is busy.
	router.GET("/health", handlers.HealthCheck)
	router.GET("/ready", handlers.ReadyCheck(sqlDB))

	router.Use(
		middleware.SecurityHeaders(),
		middleware.BodyLimit(1<<20), // 1 MB is far more than any JSON body this API accepts
		middleware.MaxInFlight(cfg.MaxInFlight),
		middleware.GlobalRateLimit(cfg.RateLimitRPS, cfg.RateLimitBurst, cfg.RateLimitExemptIPs),
	)

	// Response caching for PUBLIC read routes (see middleware.CacheGET).
	// slow: rarely changes. live: changes while matches are being scored.
	// The strings are the query parameters each route reads (they form the cache key).
	slow := func(params ...string) gin.HandlerFunc {
		return middleware.CacheGET(30*time.Second, 10*time.Minute, params...)
	}
	live := func(params ...string) gin.HandlerFunc {
		return middleware.CacheGET(10*time.Second, 5*time.Minute, params...)
	}

	tournamentRepo := repository.NewTournamentRepository(database)
	tournamentHandler := handlers.NewTournamentHandler(tournamentRepo)

	teamRepo := repository.NewTeamRepository(database)
	teamHandler := handlers.NewTeamHandler(teamRepo)

	playerRepo := repository.NewPlayerRepository(database)
	playerStatsRepo := repository.NewPlayerStatsRepository(database)
	playerHandler := handlers.NewPlayerHandler(playerRepo, playerStatsRepo)

	tournamentDayRepo := repository.NewTournamentDayRepository(database)
	dayTeamRepo := repository.NewTournamentDayTeamRepository(database)
	tournamentDayHandler := handlers.NewTournamentDayHandler(tournamentDayRepo, dayTeamRepo)

	roomRepo := repository.NewRoomRepository(database)
	roomHandler := handlers.NewRoomHandler(roomRepo)

	roomResultRepo := repository.NewRoomResultRepository(database)
	roomResultHandler := handlers.NewRoomResultHandler(roomResultRepo)

	roomFightRepo := repository.NewRoomFightRepository(database)
	roomFightHandler := handlers.NewRoomFightHandler(roomFightRepo)
	tacticalRepo := repository.NewTacticalObservationRepository(database)
	tacticalHandler := handlers.NewTacticalObservationHandler(tacticalRepo)

	authHandler := handlers.NewAuthHandler(cfg)

	teamStaffRepo := repository.NewTeamStaffRepository(database)
	teamStaffHandler := handlers.NewTeamStaffHandler(teamStaffRepo)

	weaponRepo := repository.NewWeaponRepository(database)
	weaponHandler := handlers.NewWeaponHandler(weaponRepo)

	playerCharacterRepo := repository.NewPlayerCharacterRepository(database)
	playerCharacterHandler := handlers.NewPlayerCharacterHandler(playerCharacterRepo)

	teamStatsRepo := repository.NewTeamStatsRepository(database)
	teamStatsHandler := handlers.NewTeamStatsHandler(teamStatsRepo)

	playerStatsHandler := handlers.NewPlayerStatsHandler(playerStatsRepo)

	api := router.Group("/api/v1")
	{
		// Admin login: the only account is the one in ADMIN_USERNAME / ADMIN_PASSWORD.
		api.POST("/auth/login", middleware.RateLimit(rate.Every(15*time.Second), 5), authHandler.Login)

		api.GET("/teams/:id/stats", live(), teamStatsHandler.GetProfile)
		api.GET("/teams/:id/staff", slow(), teamStaffHandler.List)

		api.GET("/tournaments", slow(), tournamentHandler.List)
		api.GET("/tournaments/:slug", slow(), tournamentHandler.GetBySlug)
		api.GET("/teams", slow("tournament_id"), teamHandler.List)
		api.GET("/teams/:id", slow(), teamHandler.GetByID)
		api.GET("/players", slow("team_id"), playerHandler.List)
		api.GET("/players/:id", live(), playerHandler.GetByID)
		api.GET("/weapons", slow(), weaponHandler.List)
		api.GET("/tournament-days", slow("tournament_id"), tournamentDayHandler.List)
		api.GET("/tournament-days/:id", slow(), tournamentDayHandler.GetByID)
		api.GET("/tournament-days/:id/teams", slow(), tournamentDayHandler.GetTeams)
		api.GET("/rooms", live("tournament_day_id"), roomHandler.List)
		api.GET("/rooms/:id", live(), roomHandler.GetByID)
		api.GET("/rooms/:id/results", live(), roomResultHandler.GetSummary)
		api.GET("/rooms/:id/fights", live(), roomFightHandler.List)
		api.GET("/standings", live("tournament_id"), roomResultHandler.GetStandings)
		api.GET("/penalties", live("tournament_id"), roomResultHandler.GetPenalties)

		api.GET("/player-leaderboard", live("tournament_id", "day_id", "session"), playerStatsHandler.GetLeaderboard)

		protected := api.Group("/")
		protected.Use(middleware.RequireAuth(cfg))
		{
			adminOnly := protected.Group("/")
			adminOnly.Use(middleware.RequireAdmin(), middleware.PurgeCacheAfterWrite())
			{
				adminOnly.POST("/tournaments", tournamentHandler.Create)
				adminOnly.POST("/teams", teamHandler.Create)
				adminOnly.POST("/players", playerHandler.Create)
				adminOnly.POST("/tournament-days", tournamentDayHandler.Create)
				adminOnly.PUT("/tournament-days/:id", tournamentDayHandler.Update)
				adminOnly.POST("/tournament-days/:id/teams", tournamentDayHandler.AssignTeams)
				adminOnly.POST("/rooms", roomHandler.Create)
				adminOnly.POST("/rooms/:id/results", roomResultHandler.Submit)
				adminOnly.GET("/rooms/:id/player-stats", roomResultHandler.GetPlayerStats)
				adminOnly.POST("/rooms/:id/fights", roomFightHandler.Create)
				adminOnly.PUT("/fights/:id", roomFightHandler.Update)
				adminOnly.DELETE("/fights/:id", roomFightHandler.Delete)
				adminOnly.GET("/rooms/:id/tactical-observations", tacticalHandler.List)
				adminOnly.POST("/rooms/:id/tactical-observations", tacticalHandler.Create)
				adminOnly.PUT("/tactical-observations/:id", tacticalHandler.Update)
				adminOnly.DELETE("/tactical-observations/:id", tacticalHandler.Delete)

				adminOnly.POST("/teams/:id/staff", teamStaffHandler.Create)
				adminOnly.DELETE("/staff/:id", teamStaffHandler.Delete)
				adminOnly.PUT("/teams/:id", teamHandler.Update)
				adminOnly.DELETE("/teams/:id", teamHandler.Delete)
				adminOnly.PUT("/players/:id", playerHandler.Update)
				adminOnly.GET("/players/:id/weapons", weaponHandler.GetPlayerKills)
				adminOnly.PUT("/players/:id/weapons", weaponHandler.SetPlayerKills)
				adminOnly.GET("/players/:id/characters", playerCharacterHandler.GetPlayerCharacters)
				adminOnly.PUT("/players/:id/characters", playerCharacterHandler.SetPlayerCharacters)
				adminOnly.DELETE("/players/:id", playerHandler.Delete)
				adminOnly.PUT("/rooms/:id", roomHandler.Update)
				adminOnly.DELETE("/rooms/:id", roomHandler.Delete)

			}
		}
	}

	// Explicit server timeouts. gin's router.Run has none, so slow or stalled clients
	// ("slowloris") could hold connections open forever and exhaust the server.
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       90 * time.Second,
		MaxHeaderBytes:    1 << 16,
	}

	serverErr := make(chan error, 1)
	go func() {
		log.Printf("starting server on port %s", cfg.Port)
		serverErr <- srv.ListenAndServe()
	}()

	// Graceful shutdown: on deploy/restart, finish in-flight requests instead of cutting them off.
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)

	select {
	case err := <-serverErr:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server failed: %v", err)
		}
	case sig := <-stop:
		log.Printf("received %v, shutting down gracefully", sig)
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		if err := srv.Shutdown(ctx); err != nil {
			log.Printf("graceful shutdown did not finish: %v", err)
		}
		if err := sqlDB.Close(); err != nil {
			log.Printf("closing database: %v", err)
		}
	}
}
