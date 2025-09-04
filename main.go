package main

import (
	"fmt"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow connections from any origin
	},
}

type Room struct {
	ID      string
	Clients map[*websocket.Conn]bool
	mutex   sync.Mutex
}

type SignalMessage struct {
	Type    string      `json:"type"`
	RoomID  string      `json:"roomId,omitempty"`
	Payload interface{} `json:"payload,omitempty"`
}

var rooms = make(map[string]*Room)
var roomsMutex sync.Mutex

// Connection to room mapping for cleanup
var connRooms = make(map[*websocket.Conn]string)
var connRoomsMutex sync.Mutex

func getLocalIP() string {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return "localhost"
	}
	
	for _, addr := range addrs {
		if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() {
			if ipnet.IP.To4() != nil {
				ip := ipnet.IP.String()
				// Prefer private network ranges
				if strings.HasPrefix(ip, "192.168.") || 
				   strings.HasPrefix(ip, "10.") || 
				   strings.HasPrefix(ip, "172.") {
					return ip
				}
			}
		}
	}
	
	// Fallback: return first non-loopback IP
	for _, addr := range addrs {
		if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() {
			if ipnet.IP.To4() != nil {
				return ipnet.IP.String()
			}
		}
	}
	
	return "localhost"
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("WebSocket upgrade error: %v", err)
		return
	}
	defer func() {
		conn.Close()
		cleanupConnection(conn)
	}()

	log.Printf("New WebSocket connection established from %s", conn.RemoteAddr())

	for {
		var msg SignalMessage
		err := conn.ReadJSON(&msg)
		if err != nil {
			log.Printf("WebSocket read error from %s: %v", conn.RemoteAddr(), err)
			break
		}

		switch msg.Type {
		case "join-room":
			handleJoinRoom(conn, msg.RoomID)
		case "offer", "answer", "ice-candidate":
			handleSignalMessage(conn, msg)
		}
	}
}

func handleJoinRoom(conn *websocket.Conn, roomID string) {
	roomsMutex.Lock()
	defer roomsMutex.Unlock()

	room, exists := rooms[roomID]
	if !exists {
		room = &Room{
			ID:      roomID,
			Clients: make(map[*websocket.Conn]bool),
		}
		rooms[roomID] = room
		log.Printf("Created new room: %s", roomID)
	}

	room.mutex.Lock()
	// Remove connection from previous room if it exists
	connRoomsMutex.Lock()
	if oldRoomID, exists := connRooms[conn]; exists {
		if oldRoom, oldExists := rooms[oldRoomID]; oldExists && oldRoomID != roomID {
			oldRoom.mutex.Lock()
			delete(oldRoom.Clients, conn)
			log.Printf("Removed client from previous room %s", oldRoomID)
			oldRoom.mutex.Unlock()
		}
	}
	connRooms[conn] = roomID
	connRoomsMutex.Unlock()

	room.Clients[conn] = true
	clientCount := len(room.Clients)
	room.mutex.Unlock()

	log.Printf("Client %s joined room %s (total clients: %d)", conn.RemoteAddr(), roomID, clientCount)

	// Send join confirmation
	response := SignalMessage{
		Type:   "room-joined",
		RoomID: roomID,
	}
	err := conn.WriteJSON(response)
	if err != nil {
		log.Printf("Error sending join confirmation: %v", err)
		return
	}

	// If there are exactly 2 clients, notify both that they can start connecting
	if clientCount == 2 {
		room.mutex.Lock()
		log.Printf("Room %s has 2 clients, initiating peer connection", roomID)
		for client := range room.Clients {
			readyMsg := SignalMessage{
				Type:   "ready-to-connect",
				RoomID: roomID,
			}
			err := client.WriteJSON(readyMsg)
			if err != nil {
				log.Printf("Error sending ready message: %v", err)
			}
		}
		room.mutex.Unlock()
	}
}

func handleSignalMessage(conn *websocket.Conn, msg SignalMessage) {
	roomsMutex.Lock()
	room, exists := rooms[msg.RoomID]
	roomsMutex.Unlock()

	if !exists {
		log.Printf("Received message for non-existent room: %s", msg.RoomID)
		return
	}

	room.mutex.Lock()
	defer room.mutex.Unlock()

	// Forward the message to all other clients in the room
	var deadConnections []*websocket.Conn
	for client := range room.Clients {
		if client != conn {
			err := client.WriteJSON(msg)
			if err != nil {
				log.Printf("Error sending message to client: %v", err)
				deadConnections = append(deadConnections, client)
			}
		}
	}

	// Clean up dead connections
	for _, deadConn := range deadConnections {
		delete(room.Clients, deadConn)
		deadConn.Close()
	}

	// Log successful message forwarding
	log.Printf("Forwarded %s message to %d clients in room %s", msg.Type, len(room.Clients)-1, msg.RoomID)
}

func cleanupConnection(conn *websocket.Conn) {
	connRoomsMutex.Lock()
	roomID, exists := connRooms[conn]
	if exists {
		delete(connRooms, conn)
	}
	connRoomsMutex.Unlock()

	if !exists {
		return
	}

	roomsMutex.Lock()
	room, roomExists := rooms[roomID]
	if !roomExists {
		roomsMutex.Unlock()
		return
	}

	room.mutex.Lock()
	delete(room.Clients, conn)
	clientCount := len(room.Clients)
	log.Printf("Client %s left room %s (remaining clients: %d)", conn.RemoteAddr(), roomID, clientCount)

	// Clean up empty rooms
	if clientCount == 0 {
		delete(rooms, roomID)
		log.Printf("Deleted empty room: %s", roomID)
	}
	room.mutex.Unlock()
	roomsMutex.Unlock()
}

func main() {
	// Serve static files
	http.Handle("/", http.FileServer(http.Dir("./web/static/")))
	
	// WebSocket endpoint for signaling
	http.HandleFunc("/ws", handleWebSocket)
	
	port := ":8080"
	localIP := getLocalIP()
	
	fmt.Printf("TandM P2P Chat Server\n")
	fmt.Printf("=====================\n")
	fmt.Printf("Local access: http://localhost%s\n", port)
	if localIP != "localhost" {
		fmt.Printf("Network access: http://%s%s\n", localIP, port)
		fmt.Printf("Share the network URL with others on the same network!\n")
	}
	fmt.Printf("Press Ctrl+C to stop\n")
	fmt.Printf("\n")
	
	log.Fatal(http.ListenAndServe(port, nil))
}