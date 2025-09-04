package room

import (
	"sync"

	"github.com/gorilla/websocket"
)

type Room struct {
	ID          string
	Clients     map[*websocket.Conn]bool
	HTTPClients map[string]bool // Remote address -> active
	Messages    map[string][]interface{} // Remote address -> pending messages
	mutex       sync.RWMutex
}

type Manager struct {
	rooms      map[string]*Room
	roomsMutex sync.RWMutex
}

func NewManager() *Manager {
	return &Manager{
		rooms: make(map[string]*Room),
	}
}

func (m *Manager) GetRoom(roomID string) *Room {
	m.roomsMutex.RLock()
	defer m.roomsMutex.RUnlock()
	return m.rooms[roomID]
}

func (m *Manager) GetOrCreate(roomID string) *Room {
	m.roomsMutex.Lock()
	defer m.roomsMutex.Unlock()

	room, exists := m.rooms[roomID]
	if !exists {
		room = &Room{
			ID:          roomID,
			Clients:     make(map[*websocket.Conn]bool),
			HTTPClients: make(map[string]bool),
			Messages:    make(map[string][]interface{}),
		}
		m.rooms[roomID] = room
	}
	return room
}

func (m *Manager) Remove(roomID string) {
	m.roomsMutex.Lock()
	defer m.roomsMutex.Unlock()
	delete(m.rooms, roomID)
}

func (r *Room) AddClient(conn *websocket.Conn) int {
	r.mutex.Lock()
	defer r.mutex.Unlock()
	r.Clients[conn] = true
	return len(r.Clients)
}

func (r *Room) RemoveClient(conn *websocket.Conn) int {
	r.mutex.Lock()
	defer r.mutex.Unlock()
	delete(r.Clients, conn)
	return len(r.Clients)
}

func (r *Room) GetClientCount() int {
	r.mutex.RLock()
	defer r.mutex.RUnlock()
	return len(r.Clients)
}

func (r *Room) BroadcastToOthers(sender *websocket.Conn, message interface{}) []error {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	var errors []error
	for client := range r.Clients {
		if client != sender {
			if err := client.WriteJSON(message); err != nil {
				errors = append(errors, err)
			}
		}
	}
	return errors
}

func (r *Room) BroadcastToAll(message interface{}) []error {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	var errors []error
	for client := range r.Clients {
		if err := client.WriteJSON(message); err != nil {
			errors = append(errors, err)
		}
	}
	return errors
}

func (r *Room) AddHTTPClient(remoteAddr string) int {
	r.mutex.Lock()
	defer r.mutex.Unlock()
	r.HTTPClients[remoteAddr] = true
	return len(r.Clients) + len(r.HTTPClients)
}

func (r *Room) RemoveHTTPClient(remoteAddr string) int {
	r.mutex.Lock()
	defer r.mutex.Unlock()
	delete(r.HTTPClients, remoteAddr)
	delete(r.Messages, remoteAddr)
	return len(r.Clients) + len(r.HTTPClients)
}

func (r *Room) BroadcastToHTTPClients(sender string, message interface{}) {
	r.mutex.Lock()
	defer r.mutex.Unlock()
	
	for clientAddr := range r.HTTPClients {
		if clientAddr != sender {
			if r.Messages[clientAddr] == nil {
				r.Messages[clientAddr] = make([]interface{}, 0)
			}
			r.Messages[clientAddr] = append(r.Messages[clientAddr], message)
		}
	}
}

func (r *Room) GetPendingMessages(remoteAddr string) []interface{} {
	r.mutex.Lock()
	defer r.mutex.Unlock()
	
	messages := r.Messages[remoteAddr]
	r.Messages[remoteAddr] = nil // Clear after reading
	
	if messages == nil {
		return []interface{}{}
	}
	return messages
}