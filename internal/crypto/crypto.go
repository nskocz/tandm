package crypto

/*
#cgo CFLAGS: -I../../cpp/include
#cgo LDFLAGS: -L../../cpp/build -ltandm-cpp
#include "go_bindings.hpp"
#include <stdlib.h>
*/
import "C"
import (
	"errors"
	"unsafe"
)

type MessageEncryption struct {
	handle C.CryptoHandle
}

func New() *MessageEncryption {
	return &MessageEncryption{
		handle: C.crypto_new(),
	}
}

func (m *MessageEncryption) Close() {
	if m.handle != nil {
		C.crypto_free(m.handle)
		m.handle = nil
	}
}

func (m *MessageEncryption) GenerateKeyPair() error {
	result := C.crypto_generate_keypair(m.handle)
	if result == 0 {
		return errors.New("failed to generate key pair")
	}
	return nil
}

func (m *MessageEncryption) GetPublicKey() (string, error) {
	cKey := C.crypto_get_public_key(m.handle)
	if cKey == nil {
		return "", errors.New("failed to get public key")
	}
	defer C.crypto_free_string(cKey)
	
	return C.GoString(cKey), nil
}

func (m *MessageEncryption) EncryptMessage(message, recipientPublicKey string) ([]byte, error) {
	cMessage := C.CString(message)
	cRecipientKey := C.CString(recipientPublicKey)
	defer C.free(unsafe.Pointer(cMessage))
	defer C.free(unsafe.Pointer(cRecipientKey))
	
	var result C.ByteArray
	success := C.crypto_encrypt_message(m.handle, cMessage, cRecipientKey, &result)
	if success == 0 {
		return nil, errors.New("encryption failed")
	}
	defer C.crypto_free_byte_array(&result)
	
	// Convert C bytes to Go slice
	data := C.GoBytes(unsafe.Pointer(result.data), C.int(result.size))
	return data, nil
}

func (m *MessageEncryption) DecryptMessage(encryptedData []byte, senderPublicKey string) (string, error) {
	cSenderKey := C.CString(senderPublicKey)
	defer C.free(unsafe.Pointer(cSenderKey))
	
	cData := C.ByteArray{
		data: (*C.char)(unsafe.Pointer(&encryptedData[0])),
		size: C.size_t(len(encryptedData)),
	}
	
	var cResult *C.char
	success := C.crypto_decrypt_message(m.handle, &cData, cSenderKey, &cResult)
	if success == 0 {
		return "", errors.New("decryption failed")
	}
	defer C.crypto_free_string(cResult)
	
	return C.GoString(cResult), nil
}

func (m *MessageEncryption) HashMessage(message string) string {
	cMessage := C.CString(message)
	defer C.free(unsafe.Pointer(cMessage))
	
	cHash := C.crypto_hash_message(m.handle, cMessage)
	defer C.crypto_free_string(cHash)
	
	return C.GoString(cHash)
}