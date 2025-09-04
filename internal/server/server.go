package server

import (
	"encoding/json"
	"net/http"
	"time"

	"tandm/internal/room"
	"tandm/internal/websocket"
	"tandm/pkg/config"
	"tandm/pkg/logger"
)

type Server struct {
	config      *config.Config
	logger      *logger.Logger
	roomManager *room.Manager
	wsHandler   *websocket.Handler
}

func New(cfg *config.Config, log *logger.Logger) *Server {
	roomManager := room.NewManager()
	wsHandler := websocket.NewHandler(roomManager, log)

	return &Server{
		config:      cfg,
		logger:      log,
		roomManager: roomManager,
		wsHandler:   wsHandler,
	}
}

func (s *Server) setupRoutes() {
	http.Handle("/", http.FileServer(http.Dir(s.config.StaticDir)))
	http.HandleFunc("/ws", s.wsHandler.HandleWebSocket)

	// HTTP polling fallback endpoints
	http.HandleFunc("/api/join", s.handleJoinRoom)
	http.HandleFunc("/api/poll", s.handlePoll)
	http.HandleFunc("/api/signal", s.handleSignal)

	// Health check endpoint
	http.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("OK"))
	})
}

func (s *Server) handleJoinRoom(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		RoomID string `json:"roomId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request", http.StatusBadRequest)
		return
	}

	room := s.roomManager.GetOrCreate(req.RoomID)
	clientCount := room.AddHTTPClient(r.RemoteAddr)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"type":        "room-joined",
		"roomId":      req.RoomID,
		"clientCount": clientCount,
	})

	s.logger.Info("HTTP client joined room", "roomId", req.RoomID, "clientCount", clientCount)
}

func (s *Server) handlePoll(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	roomID := r.URL.Query().Get("roomId")
	if roomID == "" {
		http.Error(w, "roomId required", http.StatusBadRequest)
		return
	}

	room := s.roomManager.GetRoom(roomID)
	if room == nil {
		http.Error(w, "Room not found", http.StatusNotFound)
		return
	}

	// Long polling: wait up to 30 seconds for messages
	timeout := time.After(30 * time.Second)
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-timeout:
			// No messages, return empty
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"messages": []interface{}{},
			})
			return
		case <-ticker.C:
			// Check for messages
			messages := room.GetPendingMessages(r.RemoteAddr)
			if len(messages) > 0 {
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(map[string]interface{}{
					"messages": messages,
				})
				return
			}
		}
	}
}

func (s *Server) handleSignal(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req map[string]interface{}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request", http.StatusBadRequest)
		return
	}

	roomID, ok := req["roomId"].(string)
	if !ok {
		http.Error(w, "roomId required", http.StatusBadRequest)
		return
	}

	room := s.roomManager.GetOrCreate(roomID)
	room.BroadcastToHTTPClients(r.RemoteAddr, req)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "sent"})
}

func (s *Server) Start() error {
	s.setupRoutes()
	s.logger.Info("Server starting", "port", s.config.Port)
	return http.ListenAndServe(s.config.Port, nil)
}