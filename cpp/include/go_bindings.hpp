#pragma once

#include <stdint.h>
#include <cstddef>

#ifdef __cplusplus
extern "C" {
#endif

// Crypto operations
typedef struct {
    char* data;
    size_t size;
} ByteArray;

typedef void* CryptoHandle;

CryptoHandle crypto_new();
void crypto_free(CryptoHandle handle);
int crypto_generate_keypair(CryptoHandle handle);
char* crypto_get_public_key(CryptoHandle handle);
int crypto_encrypt_message(CryptoHandle handle, const char* message, 
                          const char* recipient_public_key, ByteArray* result);
int crypto_decrypt_message(CryptoHandle handle, const ByteArray* encrypted_data,
                          const char* sender_public_key, char** result);
char* crypto_hash_message(CryptoHandle handle, const char* message);
void crypto_free_string(char* str);
void crypto_free_byte_array(ByteArray* arr);

// Compression operations
ByteArray compression_compress_data(const uint8_t* data, size_t size, int level);
ByteArray compression_decompress_data(const uint8_t* data, size_t size);
char* compression_compress_string(const char* text, int level);
char* compression_decompress_string(const char* compressed_text);
void compression_free_string(char* str);
void compression_free_byte_array(ByteArray* arr);

// Media processing
typedef void* ImageProcessorHandle;
typedef void* AudioProcessorHandle;

typedef struct {
    uint8_t* data;
    int width;
    int height;
    int channels;
    size_t data_size;
} ImageData;

ImageProcessorHandle image_processor_new();
void image_processor_free(ImageProcessorHandle handle);
int image_load_from_bytes(ImageProcessorHandle handle, const uint8_t* bytes, 
                         size_t size, ImageData* result);
ByteArray image_save_to_bytes(ImageProcessorHandle handle, const ImageData* image,
                             const char* format, int quality);
ImageData image_resize(ImageProcessorHandle handle, const ImageData* input,
                      int new_width, int new_height);
ImageData image_generate_thumbnail(ImageProcessorHandle handle, const ImageData* input,
                                  int max_size);
void image_free_data(ImageData* data);

AudioProcessorHandle audio_processor_new();
void audio_processor_free(AudioProcessorHandle handle);
int audio_processor_init(AudioProcessorHandle handle);
ByteArray audio_compress(AudioProcessorHandle handle, const int16_t* audio_data, size_t size);
ByteArray audio_decompress(AudioProcessorHandle handle, const uint8_t* compressed_data, size_t size);
void audio_free_byte_array(ByteArray* arr);

#ifdef __cplusplus
}
#endif