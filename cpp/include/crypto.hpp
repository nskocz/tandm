#pragma once

#include <string>
#include <vector>
#include <cstdint>

namespace tandm {
namespace crypto {

class MessageEncryption {
public:
    MessageEncryption();
    ~MessageEncryption();

    bool GenerateKeyPair();
    std::string GetPublicKey() const;
    
    bool EncryptMessage(const std::string& message, const std::string& recipientPublicKey, 
                       std::vector<uint8_t>& encryptedData);
    
    bool DecryptMessage(const std::vector<uint8_t>& encryptedData, 
                       const std::string& senderPublicKey, std::string& decryptedMessage);
    
    std::string HashMessage(const std::string& message) const;
    bool VerifyHash(const std::string& message, const std::string& hash) const;

private:
    class Impl;
    std::unique_ptr<Impl> pimpl;
};

} // namespace crypto
} // namespace tandm