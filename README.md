# TandM - P2P Chat with Image Sharing

A peer-to-peer chat application built with Go backend and WebRTC for direct communication. Now featuring image sharing capabilities!

## Features

### 🗨️ **Chat**
- Real-time P2P messaging without persistent storage
- Message delivery and read receipts
- Ephemeral conversations (messages deleted when room closes)

### 📁 **Universal File Sharing** ✨ NEW!
- **Images**: JPG, PNG, GIF, WebP with compression and full-screen preview
- **Documents**: PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX
- **Archives**: ZIP, RAR, 7Z 
- **Media**: MP4, MP3, AVI, WAV, FLAC
- **Code**: JS, HTML, CSS, PY, JAVA, etc.
- **Text**: TXT, MD, and more
- **Multi-file uploads**: Select and send multiple files at once
- **Smart icons**: Color-coded file type icons with FontAwesome
- **One-click download**: Direct download button for each file
- File size limits: 5MB for images, 25MB for other files
- Auto image compression to 800x600px for optimal transfer

### 🌍 **Connectivity**
- **Local Network**: Connect devices on same WiFi
- **Cross-Internet**: Global access via public tunneling
- **QR Code**: Easy room joining via QR scan
- **Manual Room ID**: Enter room codes directly

## Quick Start

### Option 1: Local Network Only
```bash
go build
./tandm
```
Access at: `http://localhost:8080` or `http://[your-local-ip]:8080`

### Option 2: Global Internet Access
```bash
./start-public.sh
```
Creates public URL accessible worldwide

## How to Use

### Creating a Room
1. Click **"Create Room"**
2. Share the QR code or URL with others
3. Wait for someone to join

### Joining a Room
1. Click **"Join Room"** and enter Room ID, OR
2. Scan QR code with mobile device, OR
3. Click shared URL link

### Sharing Files
1. Connect to a room
2. Click the **📤 file export button** (FontAwesome icon)
3. Select one or multiple files from device
4. Files are automatically processed and sent:
   - Images: Compressed for optimal transfer
   - Documents: Sent as-is with file type detection
   - Multiple files: Each sent individually with progress
5. **Receiving files**:
   - Images: Click to view full-screen
   - Documents/Files: Click download button to save
   - All files show filename, size, and type-specific icon

## Technical Details

### File Processing
- **Image compression**: Auto-resize to max 800x600px with 80% JPEG quality
- **Format support**: Handle 20+ file types with appropriate icons
- **Size validation**: 5MB limit for images, 25MB for other files  
- **Multi-file support**: Upload and send multiple files simultaneously
- **Type detection**: Automatic MIME type and extension recognition
- **Download system**: One-click download with original filenames

### P2P Architecture
- **WebRTC Data Channels**: Direct browser-to-browser communication
- **STUN Servers**: Multiple servers for better NAT traversal
- **Binary Data**: Efficient image transfer via base64 encoding
- **No Server Storage**: Images transferred directly between peers

### Network Compatibility
- **Same Network**: Direct IP connection
- **Different Networks**: Public tunnel via localtunnel
- **Mobile Friendly**: QR code scanning for easy access
- **Cross-Platform**: Works on desktop and mobile browsers

## File Structure

```
tandm/
├── main.go              # Go WebSocket signaling server
├── static/
│   ├── index.html       # Frontend UI with image support
│   └── app.js          # P2P logic + image handling
├── start-public.sh      # Auto-start with public tunnel
└── README.md           # This file
```

## Dependencies

- **Go**: WebSocket signaling server
- **localtunnel**: Public tunneling (npm install -g localtunnel)
- **QRCode.js**: QR code generation
- **WebRTC**: Browser P2P connectivity

## Security & Privacy

- **No Data Storage**: Messages and images are never stored on server
- **P2P Transfer**: Direct peer-to-peer communication
- **Ephemeral**: All data deleted when room closes
- **Local Processing**: Image compression happens client-side

## Browser Support

- Chrome/Chromium (recommended)
- Firefox
- Safari
- Edge
- Mobile browsers with WebRTC support

---

**🚀 Ready to chat and share images across the globe!**