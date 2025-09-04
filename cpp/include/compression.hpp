#pragma once

#include <string>
#include <vector>
#include <cstdint>

namespace tandm {
namespace compression {

class FileCompressor {
public:
    enum CompressionLevel {
        FAST = 1,
        BALANCED = 6,
        BEST = 9
    };

    static std::vector<uint8_t> CompressData(const std::vector<uint8_t>& data, 
                                           CompressionLevel level = BALANCED);
    
    static std::vector<uint8_t> DecompressData(const std::vector<uint8_t>& compressedData);
    
    static std::string CompressString(const std::string& text, 
                                    CompressionLevel level = BALANCED);
    
    static std::string DecompressString(const std::string& compressedText);
    
    static size_t GetCompressionRatio(size_t originalSize, size_t compressedSize);
};

class StreamCompressor {
public:
    StreamCompressor(FileCompressor::CompressionLevel level = FileCompressor::BALANCED);
    ~StreamCompressor();

    bool InitCompress();
    bool InitDecompress();
    
    std::vector<uint8_t> ProcessChunk(const std::vector<uint8_t>& chunk);
    std::vector<uint8_t> Finish();
    
    void Reset();

private:
    class Impl;
    std::unique_ptr<Impl> pimpl;
};

} // namespace compression
} // namespace tandm