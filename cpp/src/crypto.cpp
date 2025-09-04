#include "crypto.hpp"
#include <openssl/evp.h>
#include <openssl/rsa.h>
#include <openssl/pem.h>
#include <openssl/rand.h>
#include <openssl/sha.h>
#include <openssl/err.h>
#include <memory>
#include <sstream>
#include <iomanip>

namespace tandm {
namespace crypto {

class MessageEncryption::Impl {
public:
    EVP_PKEY* keyPair = nullptr;
    
    ~Impl() {
        if (keyPair) {
            EVP_PKEY_free(keyPair);
        }
    }
};

MessageEncryption::MessageEncryption() : pimpl(std::make_unique<Impl>()) {}

MessageEncryption::~MessageEncryption() = default;

bool MessageEncryption::GenerateKeyPair() {
    EVP_PKEY_CTX* ctx = EVP_PKEY_CTX_new_id(EVP_PKEY_RSA, nullptr);
    if (!ctx) return false;
    
    if (EVP_PKEY_keygen_init(ctx) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    
    if (EVP_PKEY_CTX_set_rsa_keygen_bits(ctx, 2048) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    
    if (EVP_PKEY_keygen(ctx, &pimpl->keyPair) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    
    EVP_PKEY_CTX_free(ctx);
    return true;
}

std::string MessageEncryption::GetPublicKey() const {
    if (!pimpl->keyPair) return "";
    
    BIO* bio = BIO_new(BIO_s_mem());
    if (!bio) return "";
    
    if (PEM_write_bio_PUBKEY(bio, pimpl->keyPair) != 1) {
        BIO_free(bio);
        return "";
    }
    
    char* pubKeyData = nullptr;
    long pubKeyLen = BIO_get_mem_data(bio, &pubKeyData);
    
    std::string result(pubKeyData, pubKeyLen);
    BIO_free(bio);
    
    return result;
}

bool MessageEncryption::EncryptMessage(const std::string& message, 
                                     const std::string& recipientPublicKey,
                                     std::vector<uint8_t>& encryptedData) {
    BIO* bio = BIO_new_mem_buf(recipientPublicKey.c_str(), -1);
    if (!bio) return false;
    
    EVP_PKEY* pubKey = PEM_read_bio_PUBKEY(bio, nullptr, nullptr, nullptr);
    BIO_free(bio);
    if (!pubKey) return false;
    
    EVP_PKEY_CTX* ctx = EVP_PKEY_CTX_new(pubKey, nullptr);
    if (!ctx) {
        EVP_PKEY_free(pubKey);
        return false;
    }
    
    if (EVP_PKEY_encrypt_init(ctx) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        EVP_PKEY_free(pubKey);
        return false;
    }
    
    size_t outlen;
    if (EVP_PKEY_encrypt(ctx, nullptr, &outlen, 
                        reinterpret_cast<const unsigned char*>(message.c_str()), 
                        message.length()) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        EVP_PKEY_free(pubKey);
        return false;
    }
    
    encryptedData.resize(outlen);
    if (EVP_PKEY_encrypt(ctx, encryptedData.data(), &outlen,
                        reinterpret_cast<const unsigned char*>(message.c_str()),
                        message.length()) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        EVP_PKEY_free(pubKey);
        return false;
    }
    
    encryptedData.resize(outlen);
    EVP_PKEY_CTX_free(ctx);
    EVP_PKEY_free(pubKey);
    return true;
}

bool MessageEncryption::DecryptMessage(const std::vector<uint8_t>& encryptedData,
                                     const std::string& senderPublicKey,
                                     std::string& decryptedMessage) {
    if (!pimpl->keyPair) return false;
    
    EVP_PKEY_CTX* ctx = EVP_PKEY_CTX_new(pimpl->keyPair, nullptr);
    if (!ctx) return false;
    
    if (EVP_PKEY_decrypt_init(ctx) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    
    size_t outlen;
    if (EVP_PKEY_decrypt(ctx, nullptr, &outlen, 
                        encryptedData.data(), encryptedData.size()) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    
    std::vector<unsigned char> decrypted(outlen);
    if (EVP_PKEY_decrypt(ctx, decrypted.data(), &outlen,
                        encryptedData.data(), encryptedData.size()) <= 0) {
        EVP_PKEY_CTX_free(ctx);
        return false;
    }
    
    decryptedMessage = std::string(reinterpret_cast<char*>(decrypted.data()), outlen);
    EVP_PKEY_CTX_free(ctx);
    return true;
}

std::string MessageEncryption::HashMessage(const std::string& message) const {
    unsigned char hash[SHA256_DIGEST_LENGTH];
    SHA256_CTX sha256;
    SHA256_Init(&sha256);
    SHA256_Update(&sha256, message.c_str(), message.length());
    SHA256_Final(hash, &sha256);
    
    std::stringstream ss;
    for (int i = 0; i < SHA256_DIGEST_LENGTH; i++) {
        ss << std::hex << std::setw(2) << std::setfill('0') << (int)hash[i];
    }
    return ss.str();
}

bool MessageEncryption::VerifyHash(const std::string& message, const std::string& hash) const {
    return HashMessage(message) == hash;
}

} // namespace crypto
} // namespace tandm