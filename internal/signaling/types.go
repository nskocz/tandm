package signaling

type MessageType string

const (
	JoinRoom        MessageType = "join-room"
	RoomJoined      MessageType = "room-joined"
	ReadyToConnect  MessageType = "ready-to-connect"
	Offer           MessageType = "offer"
	Answer          MessageType = "answer"
	ICECandidate    MessageType = "ice-candidate"
	PeerDisconnected MessageType = "peer-disconnected"
)

type Message struct {
	Type    MessageType `json:"type"`
	RoomID  string      `json:"roomId,omitempty"`
	Payload interface{} `json:"payload,omitempty"`
}

type JoinRoomPayload struct {
	UserID string `json:"userId,omitempty"`
}

type ICECandidatePayload struct {
	Candidate     string `json:"candidate"`
	SDPMLineIndex int    `json:"sdpMLineIndex"`
	SDPMid        string `json:"sdpMid"`
}

type RTCSessionDescription struct {
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}