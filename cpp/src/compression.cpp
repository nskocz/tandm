#include "compression.hpp"
#include <zlib.h>
#include <stdexcept>
#include <cstring>

namespace tandm {
namespace compression {

std::vector<uint8_t> FileCompressor::CompressData(const std::vector<uint8_t>& data, 
                                                 CompressionLevel level) {
    if (data.empty()) return {};
    
    z_stream strm = {};
    if (deflateInit(&strm, level) != Z_OK) {
        throw std::runtime_error("Failed to initialize compression");
    }
    
    std::vector<uint8_t> compressed;
    compressed.resize(data.size() + (data.size() >> 2) + 16); // Reserve extra space
    
    strm.avail_in = data.size();
    strm.next_in = const_cast<Bytef*>(data.data());
    strm.avail_out = compressed.size();
    strm.next_out = compressed.data();
    
    int ret = deflate(&strm, Z_FINISH);
    deflateEnd(&strm);
    
    if (ret != Z_STREAM_END) {
        throw std::runtime_error("Compression failed");
    }
    
    compressed.resize(compressed.size() - strm.avail_out);
    return compressed;
}

std::vector<uint8_t> FileCompressor::DecompressData(const std::vector<uint8_t>& compressedData) {
    if (compressedData.empty()) return {};
    
    z_stream strm = {};
    if (inflateInit(&strm) != Z_OK) {
        throw std::runtime_error("Failed to initialize decompression");
    }
    
    std::vector<uint8_t> decompressed;
    decompressed.resize(compressedData.size() * 4); // Initial guess
    
    strm.avail_in = compressedData.size();
    strm.next_in = const_cast<Bytef*>(compressedData.data());
    
    int ret;
    size_t totalOut = 0;
    
    do {
        strm.avail_out = decompressed.size() - totalOut;
        strm.next_out = decompressed.data() + totalOut;
        
        ret = inflate(&strm, Z_NO_FLUSH);
        
        if (ret == Z_STREAM_ERROR || ret == Z_DATA_ERROR || ret == Z_MEM_ERROR) {
            inflateEnd(&strm);
            throw std::runtime_error("Decompression failed");
        }
        
        totalOut = decompressed.size() - strm.avail_out;
        
        if (ret != Z_STREAM_END && strm.avail_out == 0) {
            decompressed.resize(decompressed.size() * 2);
        }
    } while (ret != Z_STREAM_END);
    
    inflateEnd(&strm);
    decompressed.resize(totalOut);
    return decompressed;
}

std::string FileCompressor::CompressString(const std::string& text, CompressionLevel level) {
    std::vector<uint8_t> data(text.begin(), text.end());
    auto compressed = CompressData(data, level);
    return std::string(compressed.begin(), compressed.end());
}

std::string FileCompressor::DecompressString(const std::string& compressedText) {
    std::vector<uint8_t> data(compressedText.begin(), compressedText.end());
    auto decompressed = DecompressData(data);
    return std::string(decompressed.begin(), decompressed.end());
}

size_t FileCompressor::GetCompressionRatio(size_t originalSize, size_t compressedSize) {
    if (originalSize == 0) return 0;
    return (originalSize - compressedSize) * 100 / originalSize;
}

class StreamCompressor::Impl {
public:
    z_stream strm = {};
    bool initialized = false;
    bool compressing = true;
    FileCompressor::CompressionLevel level;
    
    Impl(FileCompressor::CompressionLevel l) : level(l) {}
    
    ~Impl() {
        if (initialized) {
            if (compressing) {
                deflateEnd(&strm);
            } else {
                inflateEnd(&strm);
            }
        }
    }
};

StreamCompressor::StreamCompressor(FileCompressor::CompressionLevel level) 
    : pimpl(std::make_unique<Impl>(level)) {}

StreamCompressor::~StreamCompressor() = default;

bool StreamCompressor::InitCompress() {
    pimpl->compressing = true;
    int ret = deflateInit(&pimpl->strm, pimpl->level);
    pimpl->initialized = (ret == Z_OK);
    return pimpl->initialized;
}

bool StreamCompressor::InitDecompress() {
    pimpl->compressing = false;
    int ret = inflateInit(&pimpl->strm);
    pimpl->initialized = (ret == Z_OK);
    return pimpl->initialized;
}

std::vector<uint8_t> StreamCompressor::ProcessChunk(const std::vector<uint8_t>& chunk) {
    if (!pimpl->initialized || chunk.empty()) {
        return {};
    }
    
    std::vector<uint8_t> output;
    output.resize(chunk.size() * 2); // Conservative estimate
    
    pimpl->strm.avail_in = chunk.size();
    pimpl->strm.next_in = const_cast<Bytef*>(chunk.data());
    pimpl->strm.avail_out = output.size();
    pimpl->strm.next_out = output.data();
    
    int ret;
    if (pimpl->compressing) {
        ret = deflate(&pimpl->strm, Z_NO_FLUSH);
    } else {
        ret = inflate(&pimpl->strm, Z_NO_FLUSH);
    }
    
    if (ret < 0) {
        return {};
    }
    
    output.resize(output.size() - pimpl->strm.avail_out);
    return output;
}

std::vector<uint8_t> StreamCompressor::Finish() {
    if (!pimpl->initialized) {
        return {};
    }
    
    std::vector<uint8_t> output;
    output.resize(1024); // Buffer for final output
    
    pimpl->strm.avail_in = 0;
    pimpl->strm.next_in = nullptr;
    pimpl->strm.avail_out = output.size();
    pimpl->strm.next_out = output.data();
    
    int ret;
    if (pimpl->compressing) {
        ret = deflate(&pimpl->strm, Z_FINISH);
    } else {
        ret = inflate(&pimpl->strm, Z_FINISH);
    }
    
    if (ret < 0) {
        return {};
    }
    
    output.resize(output.size() - pimpl->strm.avail_out);
    return output;
}

void StreamCompressor::Reset() {
    if (pimpl->initialized) {
        if (pimpl->compressing) {
            deflateReset(&pimpl->strm);
        } else {
            inflateReset(&pimpl->strm);
        }
    }
}

} // namespace compression
} // namespace tandm