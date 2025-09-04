#include "go_bindings.hpp"
#include "crypto.hpp"
#include "compression.hpp"
#include "media_processor.hpp"
#include <cstring>
#include <cstdlib>

using namespace tandm;

// Helper functions
char* copy_string(const std::string& str) {
    char* result = static_cast<char*>(malloc(str.length() + 1));
    std::strcpy(result, str.c_str());
    return result;
}

ByteArray copy_byte_array(const std::vector<uint8_t>& data) {
    ByteArray result;
    result.size = data.size();
    result.data = static_cast<char*>(malloc(data.size()));
    std::memcpy(result.data, data.data(), data.size());
    return result;
}

// Crypto bindings
CryptoHandle crypto_new() {
    return new crypto::MessageEncryption();
}

void crypto_free(CryptoHandle handle) {
    delete static_cast<crypto::MessageEncryption*>(handle);
}

int crypto_generate_keypair(CryptoHandle handle) {
    auto* crypto = static_cast<crypto::MessageEncryption*>(handle);
    return crypto->GenerateKeyPair() ? 1 : 0;
}

char* crypto_get_public_key(CryptoHandle handle) {
    auto* crypto = static_cast<crypto::MessageEncryption*>(handle);
    std::string key = crypto->GetPublicKey();
    return copy_string(key);
}

int crypto_encrypt_message(CryptoHandle handle, const char* message,
                          const char* recipient_public_key, ByteArray* result) {
    auto* crypto = static_cast<crypto::MessageEncryption*>(handle);
    std::vector<uint8_t> encrypted;
    
    bool success = crypto->EncryptMessage(message, recipient_public_key, encrypted);
    if (success) {
        *result = copy_byte_array(encrypted);
        return 1;
    }
    return 0;
}

int crypto_decrypt_message(CryptoHandle handle, const ByteArray* encrypted_data,
                          const char* sender_public_key, char** result) {
    auto* crypto = static_cast<crypto::MessageEncryption*>(handle);
    std::vector<uint8_t> data(encrypted_data->data, 
                             encrypted_data->data + encrypted_data->size);
    std::string decrypted;
    
    bool success = crypto->DecryptMessage(data, sender_public_key, decrypted);
    if (success) {
        *result = copy_string(decrypted);
        return 1;
    }
    return 0;
}

char* crypto_hash_message(CryptoHandle handle, const char* message) {
    auto* crypto = static_cast<crypto::MessageEncryption*>(handle);
    std::string hash = crypto->HashMessage(message);
    return copy_string(hash);
}

void crypto_free_string(char* str) {
    free(str);
}

void crypto_free_byte_array(ByteArray* arr) {
    free(arr->data);
    arr->data = nullptr;
    arr->size = 0;
}

// Compression bindings
ByteArray compression_compress_data(const uint8_t* data, size_t size, int level) {
    std::vector<uint8_t> input(data, data + size);
    auto compressed = compression::FileCompressor::CompressData(
        input, static_cast<compression::FileCompressor::CompressionLevel>(level));
    return copy_byte_array(compressed);
}

ByteArray compression_decompress_data(const uint8_t* data, size_t size) {
    std::vector<uint8_t> input(data, data + size);
    auto decompressed = compression::FileCompressor::DecompressData(input);
    return copy_byte_array(decompressed);
}

char* compression_compress_string(const char* text, int level) {
    std::string compressed = compression::FileCompressor::CompressString(
        text, static_cast<compression::FileCompressor::CompressionLevel>(level));
    return copy_string(compressed);
}

char* compression_decompress_string(const char* compressed_text) {
    std::string decompressed = compression::FileCompressor::DecompressString(compressed_text);
    return copy_string(decompressed);
}

void compression_free_string(char* str) {
    free(str);
}

void compression_free_byte_array(ByteArray* arr) {
    free(arr->data);
    arr->data = nullptr;
    arr->size = 0;
}

// Image processing bindings
ImageProcessorHandle image_processor_new() {
    return new media::ImageProcessor();
}

void image_processor_free(ImageProcessorHandle handle) {
    delete static_cast<media::ImageProcessor*>(handle);
}

int image_load_from_bytes(ImageProcessorHandle handle, const uint8_t* bytes,
                         size_t size, ImageData* result) {
    auto* processor = static_cast<media::ImageProcessor*>(handle);
    std::vector<uint8_t> input(bytes, bytes + size);
    media::ImageProcessor::ImageData image_data;
    
    bool success = processor->LoadImage(input, image_data);
    if (success) {
        result->width = image_data.width;
        result->height = image_data.height;
        result->channels = image_data.channels;
        result->data_size = image_data.data.size();
        result->data = static_cast<uint8_t*>(malloc(result->data_size));
        std::memcpy(result->data, image_data.data.data(), result->data_size);
        return 1;
    }
    return 0;
}

ByteArray image_save_to_bytes(ImageProcessorHandle handle, const ImageData* image,
                             const char* format, int quality) {
    auto* processor = static_cast<media::ImageProcessor*>(handle);
    media::ImageProcessor::ImageData img_data;
    img_data.data = std::vector<uint8_t>(image->data, image->data + image->data_size);
    img_data.width = image->width;
    img_data.height = image->height;
    img_data.channels = image->channels;
    
    auto result = processor->SaveImage(img_data, format, quality);
    return copy_byte_array(result);
}

ImageData image_resize(ImageProcessorHandle handle, const ImageData* input,
                      int new_width, int new_height) {
    auto* processor = static_cast<media::ImageProcessor*>(handle);
    media::ImageProcessor::ImageData img_data;
    img_data.data = std::vector<uint8_t>(input->data, input->data + input->data_size);
    img_data.width = input->width;
    img_data.height = input->height;
    img_data.channels = input->channels;
    
    auto resized = processor->ResizeImage(img_data, new_width, new_height);
    
    ImageData result;
    result.width = resized.width;
    result.height = resized.height;
    result.channels = resized.channels;
    result.data_size = resized.data.size();
    result.data = static_cast<uint8_t*>(malloc(result.data_size));
    std::memcpy(result.data, resized.data.data(), result.data_size);
    
    return result;
}

ImageData image_generate_thumbnail(ImageProcessorHandle handle, const ImageData* input,
                                  int max_size) {
    auto* processor = static_cast<media::ImageProcessor*>(handle);
    media::ImageProcessor::ImageData img_data;
    img_data.data = std::vector<uint8_t>(input->data, input->data + input->data_size);
    img_data.width = input->width;
    img_data.height = input->height;
    img_data.channels = input->channels;
    
    auto thumbnail = processor->GenerateThumbnail(img_data, max_size);
    
    ImageData result;
    result.width = thumbnail.width;
    result.height = thumbnail.height;
    result.channels = thumbnail.channels;
    result.data_size = thumbnail.data.size();
    result.data = static_cast<uint8_t*>(malloc(result.data_size));
    std::memcpy(result.data, thumbnail.data.data(), result.data_size);
    
    return result;
}

void image_free_data(ImageData* data) {
    free(data->data);
    data->data = nullptr;
    data->data_size = 0;
}

// Audio processing bindings
AudioProcessorHandle audio_processor_new() {
    return new media::AudioProcessor();
}

void audio_processor_free(AudioProcessorHandle handle) {
    delete static_cast<media::AudioProcessor*>(handle);
}

int audio_processor_init(AudioProcessorHandle handle) {
    auto* processor = static_cast<media::AudioProcessor*>(handle);
    return processor->Initialize() ? 1 : 0;
}

ByteArray audio_compress(AudioProcessorHandle handle, const int16_t* audio_data, size_t size) {
    auto* processor = static_cast<media::AudioProcessor*>(handle);
    std::vector<int16_t> data(audio_data, audio_data + size);
    auto compressed = processor->CompressAudio(data);
    return copy_byte_array(compressed);
}

ByteArray audio_decompress(AudioProcessorHandle handle, const uint8_t* compressed_data, size_t size) {
    auto* processor = static_cast<media::AudioProcessor*>(handle);
    std::vector<uint8_t> data(compressed_data, compressed_data + size);
    auto decompressed = processor->DecompressAudio(data);
    
    // Convert int16_t to uint8_t for the ByteArray
    ByteArray result;
    result.size = decompressed.size() * sizeof(int16_t);
    result.data = static_cast<char*>(malloc(result.size));
    std::memcpy(result.data, decompressed.data(), result.size);
    
    return result;
}

void audio_free_byte_array(ByteArray* arr) {
    free(arr->data);
    arr->data = nullptr;
    arr->size = 0;
}