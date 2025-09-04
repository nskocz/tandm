class P2PChat {
    constructor() {
        this.connections = new Map(); // peerId -> {connection: RTCPeerConnection, dataChannel: DataChannel}
        this.roomId = null;
        this.peerId = null; // Our unique peer ID
        this.connectedPeers = new Set(); // Set of connected peer IDs
        this.websocket = null;
        this.messageId = 0;
        this.messages = new Map(); // Track message status
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 3;
        this.isConnecting = false;
        this.intentionalDisconnect = false;
        this.usingHTTPFallback = false;
        this.participantCount = 0;
        
        this.initializeElements();
        this.setupEventListeners();
        this.setupVisibilityListener();
        this.initializeTheme();
        
        // Auto-create room on startup
        this.autoCreateRoom();
    }
    
    initializeElements() {
        this.createRoomBtn = document.getElementById('create-room');
        this.joinRoomBtn = document.getElementById('join-room');
        this.roomIdInput = document.getElementById('room-id-input');
        this.statusDiv = document.getElementById('status');
        this.qrCodeDiv = document.getElementById('qr-code');
        this.chatContainer = document.getElementById('chat-container');
        this.messagesDiv = document.getElementById('messages');
        this.messageInput = document.getElementById('message-input');
        this.sendMessageBtn = document.getElementById('send-message');
        this.leaveRoomBtn = document.getElementById('leave-room');
        this.themeToggle = document.getElementById('theme-toggle');
        this.fileInput = document.getElementById('file-input');
        this.fileButton = document.getElementById('file-button');
        this.downloadTranscriptBtn = document.getElementById('download-transcript');
        this.imagePreview = document.getElementById('image-preview');
        this.previewImage = document.getElementById('preview-image');
        this.closePreview = document.getElementById('close-preview');
    }
    
    setupEventListeners() {
        this.createRoomBtn.addEventListener('click', () => this.createRoom());
        this.joinRoomBtn.addEventListener('click', () => this.showJoinInput());
        this.sendMessageBtn.addEventListener('click', () => this.sendMessage());
        this.leaveRoomBtn.addEventListener('click', () => this.leaveRoom());
        this.themeToggle.addEventListener('click', () => this.toggleTheme());
        this.fileButton.addEventListener('click', () => this.fileInput.click());
        this.fileInput.addEventListener('change', (e) => this.handleFileUpload(e));
        this.downloadTranscriptBtn.addEventListener('click', () => this.downloadTranscript());
        this.closePreview.addEventListener('click', () => this.hideImagePreview());
        this.imagePreview.addEventListener('click', (e) => {
            if (e.target === this.imagePreview) {
                this.hideImagePreview();
            }
        });
        
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.sendMessage();
            }
        });
        
        this.roomIdInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.joinRoom(this.roomIdInput.value);
            }
        });
    }
    
    generateRoomId() {
        return Math.random().toString(36).substring(2, 15) + 
               Math.random().toString(36).substring(2, 15);
    }
    
    generatePeerId() {
        return Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
    }
    
    async createPeerConnectionForPeer(peerId) {
        console.log('Creating connection for peer:', peerId);
        
        const isLocalNetwork = window.location.hostname === 'localhost' || 
                               window.location.hostname === '127.0.0.1' ||
                               window.location.hostname.match(/^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\./);
        
        const configuration = {
            iceServers: isLocalNetwork ? [
                { urls: 'stun:stun.l.google.com:19302' }
            ] : [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun.cloudflare.com:3478' }
            ],
            iceCandidatePoolSize: isLocalNetwork ? 5 : 10
        };
        
        const connection = new RTCPeerConnection(configuration);
        
        connection.onconnectionstatechange = () => {
            console.log(`Connection state with ${peerId}:`, connection.connectionState);
            if (connection.connectionState === 'connected') {
                this.connectedPeers.add(peerId);
                this.updateParticipantUI();
            } else if (connection.connectionState === 'failed') {
                this.connectedPeers.delete(peerId);
                this.updateParticipantUI();
            }
        };
        
        connection.oniceconnectionstatechange = () => {
            console.log(`ICE connection state with ${peerId}:`, connection.iceConnectionState);
        };
        
        const dataChannel = connection.createDataChannel('messages', { ordered: true });
        
        dataChannel.onopen = () => {
            console.log(`Data channel opened with ${peerId}`);
            this.connectedPeers.add(peerId);
            this.updateParticipantUI();
        };
        
        dataChannel.onmessage = (event) => {
            const data = JSON.parse(event.data);
            this.handleDataChannelMessage(data);
        };
        
        dataChannel.onclose = () => {
            console.log(`Data channel closed with ${peerId}`);
            this.connectedPeers.delete(peerId);
            this.connections.delete(peerId);
            this.updateParticipantUI();
        };
        
        connection.onicecandidate = (event) => {
            if (event.candidate) {
                this.sendSignalMessage({
                    type: 'ice-candidate',
                    roomId: this.roomId,
                    peerId: this.peerId,
                    targetPeer: peerId,
                    payload: event.candidate
                });
            }
        };
        
        // Also handle incoming data channels
        connection.ondatachannel = (event) => {
            const incomingChannel = event.channel;
            incomingChannel.onmessage = (event) => {
                const data = JSON.parse(event.data);
                this.handleDataChannelMessage(data);
            };
        };
        
        this.connections.set(peerId, { connection, dataChannel });
        return connection;
    }
    
    updateParticipantUI() {
        const totalParticipants = this.connectedPeers.size + 1; // +1 for ourselves
        this.participantCount = totalParticipants;
        
        if (totalParticipants >= 2) {
            this.updateStatus(`🎉 ${totalParticipants} participants connected! You can now chat.`, 'connected');
            this.showChatInterface();
        } else {
            this.updateStatus('Waiting for participants...', 'connecting');
        }
        
        console.log(`Room has ${totalParticipants} participants (${this.connectedPeers.size} peers connected)`);
    }
    
    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        
        console.log('Attempting WebSocket connection to:', wsUrl);
        this.websocket = new WebSocket(wsUrl);
        
        this.websocket.onopen = () => {
            console.log('WebSocket connected successfully');
            this.reconnectAttempts = 0; // Reset counter on successful connection
            this.updateStatus('WebSocket connected, joining room...', 'connecting');
            
            // Send the join-room message now that WebSocket is connected
            if (this.roomId) {
                console.log('Sending join-room message for room:', this.roomId);
                this.sendSignalMessage({
                    type: 'join-room',
                    roomId: this.roomId
                });
            }
        };
        
        this.websocket.onmessage = (event) => {
            const message = JSON.parse(event.data);
            this.handleSignalMessage(message);
        };
        
        this.websocket.onerror = (error) => {
            console.error('WebSocket error:', error);
            this.updateStatus('Connection error', 'disconnected');
        };
        
        this.websocket.onclose = (event) => {
            console.log('WebSocket disconnected, code:', event.code, 'reason:', event.reason);
            this.websocket = null;
            
            // Only auto-reconnect if not intentionally disconnected and haven't exceeded retry limit
            if (!this.intentionalDisconnect && this.reconnectAttempts < this.maxReconnectAttempts) {
                this.reconnectAttempts++;
                console.log(`Auto-reconnecting... attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);
                this.updateStatus(`Connection lost, reconnecting... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`, 'connecting');
                
                setTimeout(() => {
                    this.connectWebSocket();
                }, 3000 * this.reconnectAttempts); // Progressive delay
            } else {
                this.updateStatus('Connection failed', 'disconnected');
            }
        };
    }
    
    sendSignalMessage(message) {
        if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
            console.log('Sending signal message:', message);
            this.websocket.send(JSON.stringify(message));
        } else {
            console.error('WebSocket not open, cannot send message:', message);
            console.log('WebSocket state:', this.websocket?.readyState);
        }
    }
    
    async handleSignalMessage(message) {
        console.log('Received signal message:', message);
        switch (message.type) {
            case 'room-joined':
                console.log('Joined room:', message.roomId);
                this.updateStatus('Successfully joined room, waiting for participants...', 'connecting');
                this.reconnectAttempts = 0;
                break;
                
            case 'ready-to-connect':
                console.log('Ready to connect - multiple participants detected!');
                this.updateStatus('Setting up connections with participants...', 'connecting');
                // In multi-peer, we'll create offers to all existing peers
                break;
                
            case 'peer-list':
                console.log('Received peer list:', message.peers);
                await this.handlePeerList(message.peers);
                break;
                
            case 'new-peer':
                console.log('New peer joined:', message.peerId);
                await this.handleNewPeer(message.peerId);
                break;
                
            case 'peer-left':
                console.log('Peer left:', message.peerId);
                this.handlePeerLeft(message.peerId);
                break;
                
            case 'offer':
                console.log('Received offer from peer:', message.peerId);
                await this.handleOffer(message.peerId, message.payload);
                break;
                
            case 'answer':
                console.log('Received answer from peer:', message.peerId);
                await this.handleAnswer(message.peerId, message.payload);
                break;
                
            case 'ice-candidate':
                console.log('Received ICE candidate from peer:', message.peerId);
                await this.handleIceCandidate(message.peerId, message.payload);
                break;
        }
    }
    
    async handlePeerList(peers) {
        console.log('Handling peer list, existing peers:', peers);
        // Connect to all existing peers
        for (const peerId of peers) {
            if (peerId !== this.peerId && !this.connections.has(peerId)) {
                const connection = await this.createPeerConnectionForPeer(peerId);
                await this.createOfferForPeer(peerId, connection);
            }
        }
    }
    
    async handleNewPeer(peerId) {
        console.log('Handling new peer:', peerId);
        if (peerId !== this.peerId && !this.connections.has(peerId)) {
            // Create connection for new peer - they will send us an offer
            await this.createPeerConnectionForPeer(peerId);
        }
    }
    
    handlePeerLeft(peerId) {
        console.log('Handling peer left:', peerId);
        if (this.connections.has(peerId)) {
            const { connection } = this.connections.get(peerId);
            connection.close();
            this.connections.delete(peerId);
            this.connectedPeers.delete(peerId);
            this.updateParticipantUI();
        }
    }
    
    async createOfferForPeer(peerId, connection) {
        try {
            const offer = await connection.createOffer();
            await connection.setLocalDescription(offer);
            
            this.sendSignalMessage({
                type: 'offer',
                roomId: this.roomId,
                peerId: this.peerId,
                targetPeer: peerId,
                payload: offer
            });
        } catch (error) {
            console.error('Error creating offer for peer:', peerId, error);
        }
    }
    
    async handleOffer(fromPeerId, offer) {
        console.log('Handling offer from peer:', fromPeerId);
        
        let connection = this.connections.get(fromPeerId)?.connection;
        if (!connection) {
            connection = await this.createPeerConnectionForPeer(fromPeerId);
        }
        
        try {
            await connection.setRemoteDescription(offer);
            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            
            this.sendSignalMessage({
                type: 'answer',
                roomId: this.roomId,
                peerId: this.peerId,
                targetPeer: fromPeerId,
                payload: answer
            });
        } catch (error) {
            console.error('Error handling offer from peer:', fromPeerId, error);
        }
    }
    
    async handleAnswer(fromPeerId, answer) {
        console.log('Handling answer from peer:', fromPeerId);
        
        const connection = this.connections.get(fromPeerId)?.connection;
        if (connection) {
            try {
                await connection.setRemoteDescription(answer);
            } catch (error) {
                console.error('Error handling answer from peer:', fromPeerId, error);
            }
        }
    }
    
    async handleIceCandidate(fromPeerId, candidate) {
        console.log('Handling ICE candidate from peer:', fromPeerId);
        
        const connection = this.connections.get(fromPeerId)?.connection;
        if (connection) {
            try {
                await connection.addIceCandidate(candidate);
            } catch (error) {
                console.error('Error adding ICE candidate from peer:', fromPeerId, error);
            }
        }
    }
    
    async autoCreateRoom() {
        if (this.isConnecting) {
            console.log('Already connecting, skipping...');
            return;
        }
        
        this.isConnecting = true;
        this.intentionalDisconnect = false;
        
        // Generate our unique peer ID
        this.peerId = this.generatePeerId();
        console.log('Generated peer ID:', this.peerId);
        
        // Check if there's a room ID in the URL first
        const urlParams = new URLSearchParams(window.location.search);
        const urlRoomId = urlParams.get('room');
        
        if (urlRoomId) {
            // Join the room from URL
            this.roomId = urlRoomId;
            this.isHost = false;
            console.log('Detected room ID from URL:', urlRoomId);
            this.updateStatus('Joining room from URL...', 'connecting');
            this.hideRoomControls(); // Hide create/join buttons since we're joining via URL
        } else if (!this.roomId) {
            // Show manual controls instead of auto-creating
            this.updateStatus('Welcome! Create a new room or join an existing one.', 'connected');
            this.showRoomControls(); // Show create/join buttons
            this.isConnecting = false;
            return; // Don't proceed with WebSocket connection yet
        } else {
            // Reconnecting to existing room
            this.updateStatus('Reconnecting to room...', 'connecting');
            if (this.isHost) {
                this.hideRoomControls();
            }
        }
        
        try {
            this.connectWebSocket();
            await this.createPeerConnection();
            
            if (this.isHost) {
                await this.generateQRCode();
            }
            
            // WebSocket join message will be sent in onopen handler
            
            this.isConnecting = false;
        } catch (error) {
            console.error('Error creating room:', error);
            this.isConnecting = false;
            this.updateStatus('Failed to create room', 'disconnected');
        }
    }
    
    async createRoom() {
        // This method is for manual room creation
        this.roomId = this.generateRoomId();
        this.isHost = true;
        
        this.updateStatus('Creating room...', 'connecting');
        this.hideRoomControls(); // Hide the create/join buttons
        this.connectWebSocket();
        
        await this.createPeerConnection();
        await this.generateQRCode();
        
        // WebSocket join message will be sent in onopen handler
    }
    
    showJoinInput() {
        this.roomIdInput.style.display = 'inline-block';
        this.roomIdInput.focus();
        this.joinRoomBtn.textContent = 'Connect';
        this.joinRoomBtn.onclick = () => {
            if (this.roomIdInput.value.trim()) {
                this.joinRoom(this.roomIdInput.value.trim());
            }
        };
    }
    
    async joinRoom(roomId) {
        this.roomId = roomId;
        this.isHost = false;
        
        this.updateStatus('Joining room...', 'connecting');
        this.hideRoomControls(); // Hide the create/join buttons
        this.connectWebSocket();
        
        await this.createPeerConnection();
        
        // WebSocket join message will be sent in onopen handler
    }
    
    async createPeerConnection() {
        // For local network connections, use minimal configuration
        const isLocalNetwork = window.location.hostname === 'localhost' || 
                               window.location.hostname === '127.0.0.1' ||
                               window.location.hostname.match(/^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\./);
        
        const configuration = {
            iceServers: isLocalNetwork ? [
                // For local connections, just use one reliable STUN server
                { urls: 'stun:stun.l.google.com:19302' }
            ] : [
                // For internet connections, use multiple STUN servers
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun.cloudflare.com:3478' }
            ],
            iceCandidatePoolSize: isLocalNetwork ? 5 : 10
        };
        
        this.localConnection = new RTCPeerConnection(configuration);
        
        // Add connection state debugging
        this.localConnection.onconnectionstatechange = () => {
            console.log('Connection state changed to:', this.localConnection.connectionState);
            if (this.localConnection.connectionState === 'connected') {
                this.updateStatus('🎉 Connected! You can now chat.', 'connected');
            } else if (this.localConnection.connectionState === 'failed') {
                this.updateStatus('Connection failed. Please try again.', 'disconnected');
            }
        };
        
        this.localConnection.oniceconnectionstatechange = () => {
            console.log('ICE connection state changed to:', this.localConnection.iceConnectionState);
            
            if (this.localConnection.iceConnectionState === 'failed') {
                console.log('ICE connection failed, will retry...');
                this.updateStatus('Connection failed, retrying...', 'connecting');
                // Retry after a short delay
                setTimeout(() => {
                    this.retryConnection();
                }, 2000);
            }
        };
        
        // Create data channel for host
        if (this.isHost) {
            this.dataChannel = this.localConnection.createDataChannel('messages', {
                ordered: true
            });
            this.setupDataChannel(this.dataChannel);
        } else {
            // Listen for data channel from host
            this.localConnection.ondatachannel = (event) => {
                this.dataChannel = event.channel;
                this.setupDataChannel(this.dataChannel);
            };
        }
        
        this.localConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.sendSignalMessage({
                    type: 'ice-candidate',
                    roomId: this.roomId,
                    payload: event.candidate
                });
            }
        };
    }
    
    setupDataChannel(channel) {
        console.log('Setting up data channel, state:', channel.readyState);
        
        channel.onopen = () => {
            console.log('Data channel opened successfully');
            this.updateStatus('🎉 Connected! You can now chat.', 'connected');
            this.showChatInterface();
        };
        
        channel.onmessage = (event) => {
            const data = JSON.parse(event.data);
            this.handleDataChannelMessage(data);
        };
        
        channel.onclose = () => {
            console.log('Data channel closed');
            this.updateStatus('Peer disconnected, waiting for new peer...', 'connecting');
            this.hideChatInterface();
            
            // Both host and guest should keep their room alive and wait for reconnection
            if (this.roomId && !this.intentionalDisconnect) {
                // Reset peer connection to allow new connections
                if (this.localConnection) {
                    this.localConnection.close();
                }
                
                // Create new peer connection and wait for peer
                setTimeout(async () => {
                    await this.createPeerConnection();
                    
                    if (this.isHost) {
                        this.updateStatus('🎉 Your chat room is ready! Share the QR code to start chatting', 'connected');
                        // Regenerate QR code to show the room is still available
                        this.generateQRCode();
                    } else {
                        this.updateStatus('Waiting to reconnect to room...', 'connecting');
                        // Keep the same room ID and wait for host
                    }
                }, 1000);
            }
        };
        
        channel.onerror = (error) => {
            console.error('Data channel error:', error);
        };
    }
    
    async createOffer() {
        try {
            const offer = await this.localConnection.createOffer();
            await this.localConnection.setLocalDescription(offer);
            
            this.sendSignalMessage({
                type: 'offer',
                roomId: this.roomId,
                payload: offer
            });
        } catch (error) {
            console.error('Error creating offer:', error);
        }
    }
    
    async handleOffer(offer) {
        try {
            await this.localConnection.setRemoteDescription(new RTCSessionDescription(offer));
            
            const answer = await this.localConnection.createAnswer();
            await this.localConnection.setLocalDescription(answer);
            
            this.sendSignalMessage({
                type: 'answer',
                roomId: this.roomId,
                payload: answer
            });
        } catch (error) {
            console.error('Error handling offer:', error);
        }
    }
    
    async handleAnswer(answer) {
        try {
            await this.localConnection.setRemoteDescription(new RTCSessionDescription(answer));
        } catch (error) {
            console.error('Error handling answer:', error);
        }
    }
    
    async handleIceCandidate(candidate) {
        try {
            await this.localConnection.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
            console.error('Error handling ICE candidate:', error);
        }
    }
    
    async generateQRCode() {
        // Use the current URL's origin to handle both localhost and tunnel URLs
        const currentHost = window.location.host;
        const currentProtocol = window.location.protocol;
        const roomUrl = `${currentProtocol}//${currentHost}?room=${this.roomId}`;
        
        console.log('Generating QR code for URL:', roomUrl);
        
        // Just show the room code - no QR code needed
        const roomCodeDiv = document.createElement('div');
        roomCodeDiv.innerHTML = `
            <h3 style="margin: 0 0 16px 0; color: var(--primary-color);">Room Code</h3>
            <div style="background: var(--surface-hover); padding: 16px; border-radius: var(--radius-md); text-align: center; margin-bottom: 16px;">
                <code style="font-size: 1.25rem; font-weight: 600; letter-spacing: 2px; color: var(--text-primary);">${this.roomId}</code>
                <p style="margin: 8px 0 0 0; font-size: 0.875rem; color: var(--text-secondary);">Share this code with others</p>
            </div>
        `;
        
        this.qrCodeDiv.innerHTML = '';
        this.qrCodeDiv.appendChild(roomCodeDiv);
        
        const urlDiv = document.createElement('div');
        urlDiv.innerHTML = `<p>Share this link:</p><small>${roomUrl}</small>`;
        this.qrCodeDiv.appendChild(urlDiv);
            
            // Add sharing tips based on access method
            const hostname = window.location.hostname;
            const isLocalNetwork = hostname.match(/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/);
            const isPublicTunnel = hostname.includes('.loca.lt') || hostname.includes('.ngrok.io') || hostname.includes('.tunnels.') || hostname.includes('.serveo.net');
            
            if (isPublicTunnel) {
                const tipDiv = document.createElement('div');
                tipDiv.innerHTML = `<p style="margin-top: 16px; font-size: 0.875rem; color: var(--text-secondary);">
                    🌍 <strong>Internet sharing active!</strong><br>
                    Anyone worldwide can scan this QR code or use the link above to join your chat.
                    <br><br>
                    <em>Note: This public tunnel allows global access - share responsibly!</em>
                </p>`;
                tipDiv.style.background = '#fef3c7';
                tipDiv.style.borderLeft = '4px solid #f59e0b';
                tipDiv.style.padding = '16px';
                tipDiv.style.borderRadius = '8px';
                tipDiv.style.marginTop = '16px';
                this.qrCodeDiv.appendChild(tipDiv);
            } else if (isLocalNetwork || (hostname !== 'localhost' && hostname !== '127.0.0.1')) {
                const tipDiv = document.createElement('div');
                tipDiv.innerHTML = `<p style="margin-top: 16px; font-size: 0.875rem; color: var(--text-secondary);">
                    📡 <strong>Network sharing enabled!</strong><br>
                    Others on your local network can scan this QR code or use the link above to join.
                </p>`;
                tipDiv.style.background = 'var(--primary-light)';
                tipDiv.style.padding = '12px';
                tipDiv.style.borderRadius = '8px';
                tipDiv.style.marginTop = '16px';
                this.qrCodeDiv.appendChild(tipDiv);
            }
    }
    
    retryConnection() {
        console.log('Retrying WebRTC connection...');
        if (this.localConnection) {
            this.localConnection.close();
        }
        // Recreate the peer connection and try again
        this.createPeerConnection();
        if (this.isHost) {
            this.createOffer();
        }
    }
    
    sendMessage() {
        const message = this.messageInput.value.trim();
        if (message && this.connectedPeers.size > 0) {
            const messageData = {
                type: 'message',
                id: this.generateMessageId(),
                content: message,
                timestamp: Date.now()
            };
            
            let sentCount = 0;
            // Send message to all connected peers
            for (const [peerId, { dataChannel }] of this.connections) {
                if (dataChannel && dataChannel.readyState === 'open') {
                    dataChannel.send(JSON.stringify(messageData));
                    sentCount++;
                }
            }
            
            if (sentCount > 0) {
                this.displayMessage(messageData, true);
                this.messageInput.value = '';
                
                // Mark as sent after transmission
                setTimeout(() => {
                    this.markMessageSent(messageData.id);
                }, 50);
            } else {
                this.updateStatus('No active connections to send message', 'connecting');
            }
        } else if (message) {
            this.updateStatus('Not connected to any participants', 'disconnected');
        }
    }
    
    displayMessage(messageData, isLocal) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isLocal ? 'local' : 'remote'} fade-in`;
        
        // Handle both old string format and new object format
        const content = typeof messageData === 'string' ? messageData : messageData.content;
        const messageId = typeof messageData === 'object' ? messageData.id : null;
        const timestamp = typeof messageData === 'object' ? messageData.timestamp : Date.now();
        
        if (messageId) {
            messageDiv.setAttribute('data-message-id', messageId);
        }
        
        // Create message bubble
        const bubbleDiv = document.createElement('div');
        bubbleDiv.className = 'message-bubble';
        bubbleDiv.textContent = content;
        messageDiv.appendChild(bubbleDiv);
        
        // Add status icon for sent messages only
        if (isLocal && messageId) {
            const statusIcon = document.createElement('span');
            statusIcon.className = 'status-icon sending';
            statusIcon.textContent = '◷';
            statusIcon.title = 'Sending...';
            messageDiv.appendChild(statusIcon);
            
            // Store message with pending status
            this.messages.set(messageId, {
                id: messageId,
                content: content,
                status: 'sending',
                timestamp: timestamp
            });
        } else if (!isLocal && messageId) {
            // Store remote messages too for transcript generation
            this.messages.set(messageId, {
                id: messageId,
                content: content,
                status: 'received',
                timestamp: timestamp
            });
        }
        
        this.messagesDiv.appendChild(messageDiv);
        this.messagesDiv.scrollTop = this.messagesDiv.scrollHeight;
        
        // Auto-mark remote messages as read when they come into view
        if (!isLocal && !document.hidden) {
            setTimeout(() => this.markVisibleMessagesAsRead(), 100);
        }
    }
    
    updateStatus(message, className) {
        this.statusDiv.textContent = message;
        this.statusDiv.className = `status ${className}`;
    }
    
    showChatInterface() {
        this.chatContainer.style.display = 'block';
        this.createRoomBtn.disabled = true;
        this.joinRoomBtn.disabled = true;
        this.roomIdInput.disabled = true;
        this.fileButton.disabled = false;
        this.downloadTranscriptBtn.disabled = false;
        this.messageInput.focus();
    }
    
    hideChatInterface() {
        this.chatContainer.style.display = 'none';
        this.createRoomBtn.disabled = false;
        this.joinRoomBtn.disabled = false;
        this.roomIdInput.disabled = false;
        this.fileButton.disabled = true;
        this.downloadTranscriptBtn.disabled = true;
        this.qrCodeDiv.innerHTML = '';
        this.messagesDiv.innerHTML = '';
    }
    
    hideRoomControls() {
        this.createRoomBtn.style.display = 'none';
        this.joinRoomBtn.style.display = 'none';
        this.roomIdInput.style.display = 'none';
    }
    
    showRoomControls() {
        this.createRoomBtn.style.display = 'inline-block';
        this.joinRoomBtn.style.display = 'inline-block';
        this.roomIdInput.style.display = 'none';
    }
    
    leaveRoom() {
        // Check if there are messages and offer to download transcript
        if (this.messagesDiv.children.length > 0) {
            const shouldDownload = confirm('Would you like to download the chat transcript before leaving?');
            if (shouldDownload) {
                this.downloadTranscript();
            }
        }
        
        this.intentionalDisconnect = true;
        
        if (this.dataChannel) {
            this.dataChannel.close();
        }
        
        if (this.localConnection) {
            this.localConnection.close();
            this.localConnection = null;
        }
        
        if (this.websocket) {
            this.websocket.close();
        }
        
        // Clear room ID and reset state
        this.roomId = null;
        this.isHost = false;
        this.reconnectAttempts = 0;
        
        // Clear message history
        this.messages.clear();
        
        this.hideChatInterface();
        
        // Show room controls again
        this.showRoomControls();
        this.updateStatus('Welcome! Create a new room or join an existing one.', 'connected');
        
        // Reset join button
        this.joinRoomBtn.textContent = 'Join Room';
        this.joinRoomBtn.onclick = () => this.showJoinInput();
        this.roomIdInput.style.display = 'none';
        this.roomIdInput.value = '';
    }
    
    generateMessageId() {
        return ++this.messageId;
    }
    
    handleDataChannelMessage(data) {
        console.log('Received data channel message:', data);
        switch (data.type) {
            case 'message':
                this.displayMessage(data, false);
                // Send delivery confirmation
                this.sendDeliveryConfirmation(data.id);
                break;
            case 'image':
                this.displayImageMessage(data, false);
                // Send delivery confirmation
                this.sendDeliveryConfirmation(data.id);
                break;
            case 'file':
                this.displayFileMessage(data, false);
                // Send delivery confirmation
                this.sendDeliveryConfirmation(data.id);
                break;
            case 'delivery':
                console.log('Marking message delivered:', data.messageId);
                this.markMessageDelivered(data.messageId);
                break;
            case 'read':
                console.log('Marking message read:', data.messageId);
                this.markMessageRead(data.messageId);
                break;
        }
    }
    
    sendDeliveryConfirmation(messageId) {
        if (this.dataChannel && this.dataChannel.readyState === 'open') {
            const confirmation = {
                type: 'delivery',
                messageId: messageId,
                timestamp: Date.now()
            };
            console.log('Sending delivery confirmation for message:', messageId);
            this.dataChannel.send(JSON.stringify(confirmation));
        }
    }
    
    sendReadReceipt(messageId) {
        if (this.dataChannel && this.dataChannel.readyState === 'open') {
            const receipt = {
                type: 'read',
                messageId: messageId,
                timestamp: Date.now()
            };
            this.dataChannel.send(JSON.stringify(receipt));
        }
    }
    
    markMessageSent(messageId) {
        const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
        if (messageElement) {
            const statusIcon = messageElement.querySelector('.status-icon');
            if (statusIcon) {
                statusIcon.textContent = '✓';
                statusIcon.className = 'status-icon sent';
                statusIcon.title = 'Sent';
            }
        }
        
        // Update local message status
        if (this.messages.has(messageId)) {
            const msg = this.messages.get(messageId);
            msg.status = 'sent';
            this.messages.set(messageId, msg);
        }
    }
    
    markMessageDelivered(messageId) {
        const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
        if (messageElement) {
            const statusIcon = messageElement.querySelector('.status-icon');
            if (statusIcon) {
                statusIcon.textContent = '✓✓';
                statusIcon.className = 'status-icon delivered';
                statusIcon.title = 'Delivered';
            }
        }
        
        // Update local message status
        if (this.messages.has(messageId)) {
            const msg = this.messages.get(messageId);
            msg.status = 'delivered';
            this.messages.set(messageId, msg);
        }
    }
    
    markMessageRead(messageId) {
        const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
        if (messageElement) {
            const statusIcon = messageElement.querySelector('.status-icon');
            if (statusIcon) {
                statusIcon.textContent = '✓✓';
                statusIcon.className = 'status-icon read';
                statusIcon.title = 'Read';
            }
        }
        
        // Update local message status
        if (this.messages.has(messageId)) {
            const msg = this.messages.get(messageId);
            msg.status = 'read';
            this.messages.set(messageId, msg);
        }
    }
    
    setupVisibilityListener() {
        // Send read receipts when user is viewing the chat
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && this.chatContainer.style.display === 'block') {
                this.markVisibleMessagesAsRead();
            }
        });
        
        // Also mark messages as read when scrolling
        this.messagesDiv?.addEventListener('scroll', () => {
            if (!document.hidden) {
                this.markVisibleMessagesAsRead();
            }
        });
    }
    
    markVisibleMessagesAsRead() {
        const messageElements = this.messagesDiv.querySelectorAll('.message.remote[data-message-id]');
        messageElements.forEach(element => {
            const rect = element.getBoundingClientRect();
            const containerRect = this.messagesDiv.getBoundingClientRect();
            
            // Check if message is visible in the chat container
            if (rect.top >= containerRect.top && rect.bottom <= containerRect.bottom) {
                const messageId = parseInt(element.getAttribute('data-message-id'));
                if (!element.classList.contains('read-sent')) {
                    this.sendReadReceipt(messageId);
                    element.classList.add('read-sent');
                }
            }
        });
    }

    initializeTheme() {
        // Check if user has a saved theme preference
        const savedTheme = localStorage.getItem('theme') || 'light';
        this.setTheme(savedTheme);
    }

    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
        const newTheme = currentTheme === 'light' ? 'dark' : 'light';
        this.setTheme(newTheme);
    }

    setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        this.themeToggle.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
    }

    async handleFileUpload(event) {
        const files = Array.from(event.target.files);
        if (files.length === 0) return;

        for (const file of files) {
            // Check file size (limit to 25MB for general files, 5MB for images)
            const maxSize = file.type.startsWith('image/') ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
            if (file.size > maxSize) {
                alert(`File "${file.name}" is too large. Max size: ${this.formatFileSize(maxSize)}`);
                continue;
            }

            try {
                if (file.type.startsWith('image/')) {
                    // Handle images with compression
                    const compressedImage = await this.compressImage(file);
                    await this.sendImage(compressedImage, file.name);
                } else {
                    // Handle other file types
                    await this.sendFile(file);
                }
            } catch (error) {
                console.error('Error processing file:', error);
                alert(`Failed to process file: ${file.name}`);
            }
        }

        // Clear the input
        event.target.value = '';
    }

    async compressImage(file, maxWidth = 800, maxHeight = 600, quality = 0.8) {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            const img = new Image();

            img.onload = () => {
                // Calculate new dimensions
                let { width, height } = img;
                
                if (width > maxWidth || height > maxHeight) {
                    const ratio = Math.min(maxWidth / width, maxHeight / height);
                    width *= ratio;
                    height *= ratio;
                }

                canvas.width = width;
                canvas.height = height;

                // Draw and compress
                ctx.drawImage(img, 0, 0, width, height);
                
                canvas.toBlob(resolve, 'image/jpeg', quality);
            };

            img.src = URL.createObjectURL(file);
        });
    }

    async sendImage(imageBlob, filename) {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert('Not connected to peer');
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const imageData = {
                type: 'image',
                id: this.generateMessageId(),
                data: reader.result,
                filename: filename,
                size: imageBlob.size,
                timestamp: Date.now()
            };

            // Send the image
            this.dataChannel.send(JSON.stringify(imageData));
            
            // Display locally
            this.displayImageMessage(imageData, true);
            
            // Mark as sent
            setTimeout(() => {
                this.markMessageSent(imageData.id);
            }, 50);
        };

        reader.readAsDataURL(imageBlob);
    }

    async sendFile(file) {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert('Not connected to peer');
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const fileData = {
                type: 'file',
                id: this.generateMessageId(),
                data: reader.result,
                filename: file.name,
                size: file.size,
                mimeType: file.type,
                timestamp: Date.now()
            };

            // Send the file
            this.dataChannel.send(JSON.stringify(fileData));
            
            // Display locally
            this.displayFileMessage(fileData, true);
            
            // Mark as sent
            setTimeout(() => {
                this.markMessageSent(fileData.id);
            }, 50);
        };

        reader.readAsDataURL(file);
    }

    displayImageMessage(imageData, isLocal) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isLocal ? 'local' : 'remote'} fade-in`;
        
        if (imageData.id) {
            messageDiv.setAttribute('data-message-id', imageData.id);
        }

        // Create image container
        const imageContainer = document.createElement('div');
        imageContainer.className = 'image-message';

        // Create image element
        const img = document.createElement('img');
        img.src = imageData.data;
        img.alt = imageData.filename || 'Shared image';
        img.addEventListener('click', () => this.showImagePreview(imageData.data));

        // Create caption
        const caption = document.createElement('div');
        caption.className = 'image-caption';
        caption.textContent = `${imageData.filename || 'Image'} (${this.formatFileSize(imageData.size || 0)})`;

        imageContainer.appendChild(img);
        imageContainer.appendChild(caption);
        messageDiv.appendChild(imageContainer);

        // Add status icon for sent images
        if (isLocal && imageData.id) {
            const statusIcon = document.createElement('span');
            statusIcon.className = 'status-icon sending';
            statusIcon.textContent = '◷';
            statusIcon.title = 'Sending...';
            messageDiv.appendChild(statusIcon);

            // Store message with pending status
            this.messages.set(imageData.id, {
                id: imageData.id,
                type: 'image',
                data: imageData.data,
                filename: imageData.filename,
                status: 'sending',
                timestamp: imageData.timestamp || Date.now()
            });
        }

        this.messagesDiv.appendChild(messageDiv);
        this.messagesDiv.scrollTop = this.messagesDiv.scrollHeight;

        // Auto-mark remote images as read when they come into view
        if (!isLocal && !document.hidden) {
            setTimeout(() => this.markVisibleMessagesAsRead(), 100);
        }
    }

    displayFileMessage(fileData, isLocal) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isLocal ? 'local' : 'remote'} fade-in`;
        
        if (fileData.id) {
            messageDiv.setAttribute('data-message-id', fileData.id);
        }

        // Create file container
        const fileContainer = document.createElement('div');
        fileContainer.className = `file-message ${isLocal ? 'local' : ''}`;

        // Create file header
        const fileHeader = document.createElement('div');
        fileHeader.className = 'file-header';

        // File icon based on type
        const fileIcon = document.createElement('div');
        fileIcon.className = `file-icon ${this.getFileIconClass(fileData.filename, fileData.mimeType)}`;
        fileIcon.innerHTML = this.getFileIcon(fileData.filename, fileData.mimeType);

        // File info
        const fileInfo = document.createElement('div');
        fileInfo.className = 'file-info';

        const fileName = document.createElement('div');
        fileName.className = 'file-name';
        fileName.textContent = fileData.filename || 'Unknown file';

        const fileSize = document.createElement('div');
        fileSize.className = 'file-size';
        fileSize.textContent = this.formatFileSize(fileData.size || 0);

        fileInfo.appendChild(fileName);
        fileInfo.appendChild(fileSize);

        // Download button
        const downloadBtn = document.createElement('button');
        downloadBtn.className = 'file-download';
        downloadBtn.innerHTML = '<i class="fa-solid fa-download"></i>';
        downloadBtn.title = 'Download file';
        downloadBtn.addEventListener('click', () => this.downloadFile(fileData));

        fileHeader.appendChild(fileIcon);
        fileHeader.appendChild(fileInfo);
        fileHeader.appendChild(downloadBtn);
        fileContainer.appendChild(fileHeader);

        messageDiv.appendChild(fileContainer);

        // Add status icon for sent files
        if (isLocal && fileData.id) {
            const statusIcon = document.createElement('span');
            statusIcon.className = 'status-icon sending';
            statusIcon.textContent = '◷';
            statusIcon.title = 'Sending...';
            messageDiv.appendChild(statusIcon);

            // Store message with pending status
            this.messages.set(fileData.id, {
                id: fileData.id,
                type: 'file',
                data: fileData.data,
                filename: fileData.filename,
                mimeType: fileData.mimeType,
                status: 'sending',
                timestamp: fileData.timestamp || Date.now()
            });
        }

        this.messagesDiv.appendChild(messageDiv);
        this.messagesDiv.scrollTop = this.messagesDiv.scrollHeight;

        // Auto-mark remote files as read when they come into view
        if (!isLocal && !document.hidden) {
            setTimeout(() => this.markVisibleMessagesAsRead(), 100);
        }
    }

    getFileIconClass(filename, mimeType) {
        const extension = filename ? filename.split('.').pop().toLowerCase() : '';
        
        if (mimeType && mimeType.startsWith('image/')) return 'image';
        
        switch (extension) {
            case 'pdf': return 'pdf';
            case 'doc': case 'docx': return 'doc';
            case 'xls': case 'xlsx': return 'xls';
            case 'ppt': case 'pptx': return 'ppt';
            case 'zip': case 'rar': case '7z': return 'zip';
            case 'txt': case 'md': return 'txt';
            default: return 'default';
        }
    }

    getFileIcon(filename, mimeType) {
        const extension = filename ? filename.split('.').pop().toLowerCase() : '';
        
        if (mimeType && mimeType.startsWith('image/')) return '<i class="fa-solid fa-image"></i>';
        
        switch (extension) {
            case 'pdf': return '<i class="fa-solid fa-file-pdf"></i>';
            case 'doc': case 'docx': return '<i class="fa-solid fa-file-word"></i>';
            case 'xls': case 'xlsx': return '<i class="fa-solid fa-file-excel"></i>';
            case 'ppt': case 'pptx': return '<i class="fa-solid fa-file-powerpoint"></i>';
            case 'zip': case 'rar': case '7z': return '<i class="fa-solid fa-file-zipper"></i>';
            case 'txt': case 'md': return '<i class="fa-solid fa-file-lines"></i>';
            case 'mp4': case 'avi': case 'mkv': return '<i class="fa-solid fa-file-video"></i>';
            case 'mp3': case 'wav': case 'flac': return '<i class="fa-solid fa-file-audio"></i>';
            case 'js': case 'html': case 'css': case 'py': case 'java': return '<i class="fa-solid fa-file-code"></i>';
            default: return '<i class="fa-solid fa-file"></i>';
        }
    }

    downloadFile(fileData) {
        const link = document.createElement('a');
        link.href = fileData.data;
        link.download = fileData.filename || 'download';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    showImagePreview(imageSrc) {
        this.previewImage.src = imageSrc;
        this.imagePreview.style.display = 'flex';
    }

    hideImagePreview() {
        this.imagePreview.style.display = 'none';
        this.previewImage.src = '';
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
    
    downloadTranscript() {
        // Check if there are any messages to download
        if (this.messagesDiv.children.length === 0) {
            alert('No messages to download');
            return;
        }
        
        // Generate transcript content
        const transcript = this.generateTranscript();
        
        // Create and download the file
        const blob = new Blob([transcript], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `tandm-chat-transcript-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }
    
    generateTranscript() {
        let transcript = '';
        transcript += 'TandM Chat Transcript\\n';
        transcript += '===================\\n';
        transcript += `Downloaded: ${new Date().toLocaleString()}\\n`;
        transcript += `Room ID: ${this.roomId || 'Unknown'}\\n\\n`;
        
        // Process each message
        const messages = Array.from(this.messagesDiv.children);
        for (const messageElement of messages) {
            const isLocal = messageElement.classList.contains('local');
            const isRemote = messageElement.classList.contains('remote');
            
            if (!isLocal && !isRemote) continue;
            
            const sender = isLocal ? 'You' : 'Peer';
            const timestamp = this.extractTimestampFromMessage(messageElement);
            
            // Handle different message types
            if (messageElement.querySelector('.message-bubble')) {
                // Text message
                const content = messageElement.querySelector('.message-bubble').textContent;
                transcript += `[${timestamp}] ${sender}: ${content}\\n`;
            } else if (messageElement.querySelector('.image-message')) {
                // Image message
                const imageCaption = messageElement.querySelector('.image-caption');
                const imageName = imageCaption ? imageCaption.textContent : 'Image';
                transcript += `[${timestamp}] ${sender}: [IMAGE] ${imageName}\\n`;
            } else if (messageElement.querySelector('.file-message')) {
                // File message
                const fileName = messageElement.querySelector('.file-name');
                const fileSize = messageElement.querySelector('.file-size');
                const name = fileName ? fileName.textContent : 'Unknown file';
                const size = fileSize ? fileSize.textContent : '';
                transcript += `[${timestamp}] ${sender}: [FILE] ${name} ${size}\\n`;
            }
        }
        
        transcript += '\\n===================\\n';
        transcript += 'End of transcript\\n';
        
        return transcript;
    }
    
    extractTimestampFromMessage(messageElement) {
        // Try to get timestamp from stored message data
        const messageId = messageElement.getAttribute('data-message-id');
        if (messageId && this.messages.has(parseInt(messageId))) {
            const messageData = this.messages.get(parseInt(messageId));
            return new Date(messageData.timestamp).toLocaleTimeString();
        }
        
        // Fallback: use current time (not ideal but better than nothing)
        return new Date().toLocaleTimeString();
    }
    
    async startHTTPPolling() {
        this.usingHTTPFallback = true;
        
        try {
            // Join the room via HTTP
            const joinResponse = await fetch('/api/join', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ roomId: this.roomId })
            });
            
            if (!joinResponse.ok) {
                throw new Error('Failed to join room via HTTP');
            }
            
            const joinData = await joinResponse.json();
            console.log('Joined room via HTTP polling:', joinData);
            
            // Handle the room-joined event
            await this.handleSignalMessage(joinData);
            
            // Start polling for messages
            this.pollForMessages();
            
        } catch (error) {
            console.error('HTTP polling setup failed:', error);
            this.updateStatus('Connection failed', 'disconnected');
        }
    }
    
    async pollForMessages() {
        if (this.intentionalDisconnect || !this.usingHTTPFallback) {
            return;
        }
        
        try {
            const response = await fetch(`/api/poll?roomId=${this.roomId}`, {
                method: 'GET'
            });
            
            if (!response.ok) {
                throw new Error('Polling request failed');
            }
            
            const data = await response.json();
            
            // Process any received messages
            if (data.messages && data.messages.length > 0) {
                for (const message of data.messages) {
                    await this.handleSignalMessage(message);
                }
            }
            
            // Continue polling
            setTimeout(() => this.pollForMessages(), 100);
            
        } catch (error) {
            console.error('Polling error:', error);
            
            // Retry after a delay
            if (!this.intentionalDisconnect) {
                setTimeout(() => this.pollForMessages(), 5000);
            }
        }
    }
    
    async sendHTTPSignal(message) {
        try {
            const response = await fetch('/api/signal', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(message)
            });
            
            if (!response.ok) {
                throw new Error('Failed to send signal via HTTP');
            }
            
            console.log('Sent signal via HTTP:', message);
            
        } catch (error) {
            console.error('Failed to send HTTP signal:', error);
        }
    }
}

// Initialize the app when page loads
document.addEventListener('DOMContentLoaded', () => {
    const chat = new P2PChat();
    
    // The auto-room creation is now handled in the constructor
    // URL parameter handling is done in autoCreateRoom() method
});