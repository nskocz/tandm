package config

import (
	"net"
	"os"
	"strings"
)

type Config struct {
	Port     string
	LocalIP  string
	LogLevel string
	StaticDir string
}

func Load() *Config {
	return &Config{
		Port:      getEnv("PORT", ":8080"),
		LocalIP:   getLocalIP(),
		LogLevel:  getEnv("LOG_LEVEL", "info"),
		StaticDir: getEnv("STATIC_DIR", "./web/static"),
	}
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func getLocalIP() string {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return "localhost"
	}
	
	for _, addr := range addrs {
		if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() {
			if ipnet.IP.To4() != nil {
				ip := ipnet.IP.String()
				if strings.HasPrefix(ip, "192.168.") || 
				   strings.HasPrefix(ip, "10.") || 
				   strings.HasPrefix(ip, "172.") {
					return ip
				}
			}
		}
	}
	
	for _, addr := range addrs {
		if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() {
			if ipnet.IP.To4() != nil {
				return ipnet.IP.String()
			}
		}
	}
	
	return "localhost"
}