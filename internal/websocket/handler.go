package websocket

import (
	"encoding/json"
	"net/http"

	"github.com/gorilla/websocket"
	"tandm/internal/room"
	"tandm/internal/signaling"
	"tandm/pkg/logger"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

type Handler struct {
	roomManager *room.Manager
	logger      *logger.Logger
}

func NewHandler(roomManager *room.Manager, logger *logger.Logger) *Handler {
	return &Handler{
		roomManager: roomManager,
		logger:      logger,
	}
}

func (h *Handler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		h.logger.Error("WebSocket upgrade error", "error", err)
		return
	}
	defer conn.Close()

	h.logger.Info("New WebSocket connection established")
	
	var currentRoomID string

	for {
		var msg signaling.Message
		err := conn.ReadJSON(&msg)
		if err != nil {
			h.logger.Debug("WebSocket read error", "error", err)
			break
		}

		switch msg.Type {
		case signaling.JoinRoom:
			currentRoomID = msg.RoomID
			h.handleJoinRoom(conn, msg.RoomID)
		case signaling.Offer, signaling.Answer, signaling.ICECandidate:
			h.handleSignalMessage(conn, msg)
		}
	}
	
	// Clean up when connection closes
	if currentRoomID != "" {
		if room := h.roomManager.GetRoom(currentRoomID); room != nil {
			clientCount := room.RemoveClient(conn)
			h.logger.Info("Client left room", "roomId", currentRoomID, "remainingClients", clientCount)
			
			// If room is empty, remove it
			if clientCount == 0 {
				h.roomManager.Remove(currentRoomID)
				h.logger.Info("Room removed (no clients)", "roomId", currentRoomID)
			}
		}
	}
}

func (h *Handler) handleJoinRoom(conn *websocket.Conn, roomID string) {
	room := h.roomManager.GetOrCreate(roomID)
	clientCount := room.AddClient(conn)

	h.logger.Info("Client joined room", "roomId", roomID, "clientCount", clientCount)

	response := signaling.Message{
		Type:   signaling.RoomJoined,
		RoomID: roomID,
	}
	if err := conn.WriteJSON(response); err != nil {
		h.logger.Error("Failed to send room-joined message", "error", err)
		return
	}

	if clientCount >= 2 {
		readyMsg := signaling.Message{
			Type:   signaling.ReadyToConnect,
			RoomID: roomID,
		}
		if errors := room.BroadcastToAll(readyMsg); len(errors) > 0 {
			for _, err := range errors {
				h.logger.Error("Failed to broadcast ready message", "error", err)
			}
		}
		h.logger.Info("Room has multiple clients, initiating peer connections", "roomId", roomID, "clientCount", clientCount)
	}
}

func (h *Handler) handleSignalMessage(conn *websocket.Conn, msg signaling.Message) {
	room := h.roomManager.GetOrCreate(msg.RoomID)
	
	if errors := room.BroadcastToOthers(conn, msg); len(errors) > 0 {
		for _, err := range errors {
			h.logger.Error("Error forwarding message", "error", err)
		}
	}
}