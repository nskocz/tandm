#!/bin/bash

echo "🚀 Starting TandM with Public Internet Access"
echo "=============================================="
echo ""

# Kill any existing processes
echo "🧹 Cleaning up existing processes..."
pkill -f "./tandm" 2>/dev/null || true
pkill -f "lt --port 8080" 2>/dev/null || true

# Start the Go server in background
echo "🌐 Starting TandM server..."
./tandm &
SERVER_PID=$!

# Wait a moment for server to start
sleep 2

# Start localtunnel for public access
echo "🌍 Creating public tunnel..."
lt --port 8080 &
TUNNEL_PID=$!

# Wait for tunnel to establish
sleep 3

echo ""
echo "✅ TandM is now running!"
echo ""
echo "📱 Local Access:"
echo "   http://localhost:8080"
echo "   http://$(ipconfig getifaddr en0 2>/dev/null || echo "local-ip"):8080"
echo ""
echo "🌍 Internet Access:"
echo "   Check the tunnel output above for the public URL"
echo "   (Something like: https://xxx-xxx-xxx.loca.lt)"
echo ""
echo "💡 Tips:"
echo "   • Share the public URL with anyone worldwide"
echo "   • QR codes work for easy mobile access"
echo "   • Press Ctrl+C to stop both services"
echo ""

# Function to handle cleanup on exit
cleanup() {
    echo ""
    echo "🛑 Stopping TandM services..."
    kill $SERVER_PID 2>/dev/null || true
    kill $TUNNEL_PID 2>/dev/null || true
    pkill -f "./tandm" 2>/dev/null || true
    pkill -f "lt --port 8080" 2>/dev/null || true
    echo "✅ All services stopped."
    exit 0
}

# Set up signal handlers
trap cleanup SIGINT SIGTERM

# Keep script running
echo "🔄 Services running... Press Ctrl+C to stop"
wait