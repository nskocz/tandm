#pragma once

#include <string>
#include <vector>
#include <cstdint>

namespace tandm {
namespace media {

struct AudioConfig {
    int sampleRate = 44100;
    int channels = 2;
    int bitDepth = 16;
    float quality = 0.8f;
};

struct VideoConfig {
    int width = 1280;
    int height = 720;
    int frameRate = 30;
    float quality = 0.8f;
    std::string codec = "h264";
};

class AudioProcessor {
public:
    AudioProcessor(const AudioConfig& config = AudioConfig{});
    ~AudioProcessor();

    bool Initialize();
    void Shutdown();
    
    std::vector<uint8_t> CompressAudio(const std::vector<int16_t>& audioData);
    std::vector<int16_t> DecompressAudio(const std::vector<uint8_t>& compressedData);
    
    // Real-time processing
    std::vector<uint8_t> ProcessAudioFrame(const std::vector<int16_t>& frame);
    
    // Noise reduction and filtering
    std::vector<int16_t> ReduceNoise(const std::vector<int16_t>& audioData);
    std::vector<int16_t> ApplyFilter(const std::vector<int16_t>& audioData, 
                                   float lowCutoff, float highCutoff);

private:
    class Impl;
    std::unique_ptr<Impl> pimpl;
};

class ImageProcessor {
public:
    ImageProcessor();
    ~ImageProcessor();

    struct ImageData {
        std::vector<uint8_t> data;
        int width;
        int height;
        int channels;
    };

    bool LoadImage(const std::vector<uint8_t>& imageBytes, ImageData& output);
    std::vector<uint8_t> SaveImage(const ImageData& image, const std::string& format = "jpeg", int quality = 85);
    
    ImageData ResizeImage(const ImageData& input, int newWidth, int newHeight);
    ImageData CompressImage(const ImageData& input, float quality = 0.8f);
    
    // Fast thumbnail generation
    ImageData GenerateThumbnail(const ImageData& input, int maxSize = 200);

private:
    class Impl;
    std::unique_ptr<Impl> pimpl;
};

class VideoProcessor {
public:
    VideoProcessor(const VideoConfig& config = VideoConfig{});
    ~VideoProcessor();

    bool Initialize();
    void Shutdown();
    
    // Frame processing for real-time chat
    std::vector<uint8_t> CompressFrame(const std::vector<uint8_t>& frameData, 
                                     int width, int height);
    
    std::vector<uint8_t> DecompressFrame(const std::vector<uint8_t>& compressedFrame);
    
    // Adaptive bitrate based on network conditions
    void SetQuality(float quality);
    float GetCurrentQuality() const;

private:
    class Impl;
    std::unique_ptr<Impl> pimpl;
};

} // namespace media
} // namespace tandm