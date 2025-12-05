/*
MPE Private-AI Connector Agent
Customer-side component for key management, attestation, and encryption
Enterprise-grade security for Private-AI SaaS
*/

package main

import (
    "context"
    "crypto/aes"
    "crypto/cipher"
    "crypto/rand"
    "crypto/sha256"
    "crypto/tls"
    "crypto/x509"
    "encoding/base64"
    "encoding/json"
    "fmt"
    "io"
    "log"
    "net"
    "net/http"
    "os"
    "path/filepath"
    "strings"
    "time"

    "github.com/google/uuid"
    "golang.org/x/crypto/pbkdf2"
)

const (
    API_BASE_URL = "https://api.privateai.cloud"
    VAULT_ADDR = "http://vault:8200"
    MAX_PAYLOAD_SIZE = 10 * 1024 * 1024 // 10MB
    ATTESTATION_TIMEOUT = 30 * time.Second
    ENCRYPTION_ITERATIONS = 100000
)

// Configuration structure
type Config struct {
    TenantID         string `json:"tenant_id"`
    OrganizationName string `json:"organization_name"`
    Region          string `json:"region"`
    TEEType         string `json:"tee_type"`
    APIKey          string `json:"api_key"`
    VaultToken      string `json:"vault_token,omitempty"`
    AttestationURL  string `json:"attestation_url"`
    EncryptionKey   string `json:"encryption_key"` // Base64 encoded
}

// Request/Response structures
type InferenceRequest struct {
    TenantID         string                 `json:"tenant_id"`
    ModelName        string                 `json:"model_name"`
    Data             map[string]interface{} `json:"data"`
    RequestMetadata  map[string]interface{} `json:"request_metadata"`
}

type EncryptedPayload struct {
    Payload        string            `json:"payload"`
    Algorithm      string            `json:"algorithm"`
    KeyDerivation  string            `json:"key_derivation"`
    Salt           string            `json:"salt"`
    IV             string            `json:"iv"`
    Metadata       map[string]string `json:"metadata"`
}

type InferenceResponse struct {
    InferenceID       string `json:"inference_id"`
    EncryptedResult   string `json:"encrypted_result"`
    ProcessingTimeMs  int64  `json:"processing_time_ms"`
    AttestationHash   string `json:"attestation_hash"`
}

// Attestation result
type AttestationResult struct {
    IsValid      bool   `json:"is_valid"`
    Measurement  string `json:"measurement"`
    Quote        string `json:"quote"`
    Timestamp    string `json:"timestamp"`
    TEEType      string `json:"tee_type"`
}

// Global configuration
var config *Config
var httpClient *http.Client

func main() {
    log.Println("Starting MPE Private-AI Connector Agent...")
    
    // Initialize configuration
    if err := loadConfig(); err != nil {
        log.Fatalf("Failed to load configuration: %v", err)
    }
    
    // Initialize HTTP client with TLS
    if err := initializeHTTPClient(); err != nil {
        log.Fatalf("Failed to initialize HTTP client: %v", err)
    }
    
    // Perform attestation
    if err := performAttestation(); err != nil {
        log.Fatalf("Attestation failed: %v", err)
    }
    
    // Start listening for inference requests
    if err := startInferenceListener(); err != nil {
        log.Fatalf("Failed to start inference listener: %v", err)
    }
}

func loadConfig() error {
    // Try to load from config file first
    configPath := os.Getenv("MPE_AGENT_CONFIG")
    if configPath == "" {
        configPath = "/etc/mpe-agent/config.json"
    }
    
    data, err := os.ReadFile(configPath)
    if err != nil {
        log.Printf("Config file not found at %s, trying environment variables", configPath)
        return loadConfigFromEnv()
    }
    
    config = &Config{}
    if err := json.Unmarshal(data, config); err != nil {
        return fmt.Errorf("failed to parse config file: %v", err)
    }
    
    // Validate required fields
    if config.TenantID == "" || config.APIKey == "" {
        return fmt.Errorf("missing required configuration: tenant_id and api_key")
    }
    
    return nil
}

func loadConfigFromEnv() error {
    config = &Config{
        TenantID:       os.Getenv("MPE_TENANT_ID"),
        OrganizationName: os.Getenv("MPE_ORG_NAME"),
        Region:         os.Getenv("MPE_REGION", "us-east-1"),
        TEEType:        os.Getenv("MPE_TEE_TYPE", "nitro_enclave"),
        APIKey:         os.Getenv("MPE_API_KEY"),
        VaultToken:     os.Getenv("MPE_VAULT_TOKEN"),
        AttestationURL: os.Getenv("MPE_ATTESTATION_URL"),
        EncryptionKey:  os.Getenv("MPE_ENCRYPTION_KEY"),
    }
    
    if config.TenantID == "" || config.APIKey == "" {
        return fmt.Errorf("missing required environment variables: MPE_TENANT_ID and MPE_API_KEY")
    }
    
    return nil
}

func initializeHTTPClient() error {
    // Create custom TLS configuration
    tlsConfig := &tls.Config{
        MinVersion:         tls.VersionTLS12,
        InsecureSkipVerify: false,
        CipherSuites: []uint16{
            tls.TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384,
            tls.TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,
        },
        PreferServerCipherSuites: true,
    }
    
    // Load client certificate for mTLS
    certFile := os.Getenv("MPE_CLIENT_CERT")
    keyFile := os.Getenv("MPE_CLIENT_KEY")
    
    if certFile != "" && keyFile != "" {
        cert, err := tls.LoadX509KeyPair(certFile, keyFile)
        if err != nil {
            log.Printf("Warning: Failed to load client certificate: %v", err)
        } else {
            tlsConfig.Certificates = []tls.Certificate{cert}
        }
    }
    
    transport := &http.Transport{
        TLSClientConfig:   tlsConfig,
        DisableCompression: true,
        MaxIdleConns:      10,
        MaxIdleConnsPerHost: 5,
        IdleConnTimeout:   90 * time.Second,
    }
    
    httpClient = &http.Client{
        Transport: transport,
        Timeout:   60 * time.Second,
    }
    
    return nil
}

func performAttestation() error {
    log.Println("Performing remote attestation...")
    
    ctx, cancel := context.WithTimeout(context.Background(), ATTESTATION_TIMEOUT)
    defer cancel()
    
    req, err := http.NewRequestWithContext(ctx, "POST", 
        fmt.Sprintf("%s/attestation/verify", config.AttestationURL), 
        strings.NewReader(fmt.Sprintf(`{"tenant_id":"%s"}`, config.TenantID)))
    
    if err != nil {
        return fmt.Errorf("failed to create attestation request: %v", err)
    }
    
    req.Header.Set("Content-Type", "application/json")
    req.Header.Set("X-Tenant-ID", config.TenantID)
    req.Header.Set("X-API-Key", config.APIKey)
    
    resp, err := httpClient.Do(req)
    if err != nil {
        return fmt.Errorf("attestation request failed: %v", err)
    }
    defer resp.Body.Close()
    
    if resp.StatusCode != http.StatusOK {
        body, _ := io.ReadAll(resp.Body)
        return fmt.Errorf("attestation failed with status %d: %s", resp.StatusCode, string(body))
    }
    
    var result AttestationResult
    if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
        return fmt.Errorf("failed to parse attestation response: %v", err)
    }
    
    if !result.IsValid {
        return fmt.Errorf("attestation verification failed")
    }
    
    log.Printf("Attestation successful - TEE Type: %s, Measurement: %s", result.TEEType, result.Measurement)
    return nil
}

func startInferenceListener() error {
    // Listen on local socket for inference requests
    socketPath := "/var/run/mpe-agent/inference.sock"
    
    // Ensure directory exists
    if err := os.MkdirAll(filepath.Dir(socketPath), 0755); err != nil {
        return fmt.Errorf("failed to create socket directory: %v", err)
    }
    
    // Remove existing socket if present
    os.Remove(socketPath)
    
    listener, err := net.Listen("unix", socketPath)
    if err != nil {
        return fmt.Errorf("failed to create socket listener: %v", err)
    }
    defer listener.Close()
    
    log.Printf("Inference listener started on %s", socketPath)
    
    for {
        conn, err := listener.Accept()
        if err != nil {
            log.Printf("Failed to accept connection: %v", err)
            continue
        }
        
        go handleInferenceConnection(conn)
    }
}

func handleInferenceConnection(conn net.Conn) {
    defer conn.Close()
    
    // Read request
    data, err := io.ReadAll(conn)
    if err != nil {
        log.Printf("Failed to read request: %v", err)
        return
    }
    
    if len(data) > MAX_PAYLOAD_SIZE {
        log.Printf("Request too large: %d bytes", len(data))
        return
    }
    
    var req InferenceRequest
    if err := json.Unmarshal(data, &req); err != nil {
        log.Printf("Failed to parse inference request: %v", err)
        return
    }
    
    // Validate tenant ID
    if req.TenantID != config.TenantID {
        log.Printf("Invalid tenant ID: %s", req.TenantID)
        return
    }
    
    // Encrypt the payload
    encryptedPayload, err := encryptPayload(req.Data)
    if err != nil {
        log.Printf("Failed to encrypt payload: %v", err)
        return
    }
    
    // Send to inference API
    inferenceReq := struct {
        TenantID         string        `json:"tenant_id"`
        ModelName        string        `json:"model_name"`
        EncryptedPayload EncryptedPayload `json:"encrypted_payload"`
        RequestMetadata  map[string]interface{} `json:"request_metadata"`
    }{
        TenantID:         req.TenantID,
        ModelName:        req.ModelName,
        EncryptedPayload: encryptedPayload,
        RequestMetadata:  req.RequestMetadata,
    }
    
    payload, _ := json.Marshal(inferenceReq)
    
    apiReq, err := http.NewRequest("POST", fmt.Sprintf("%s/v1/inference", API_BASE_URL), 
        strings.NewReader(string(payload)))
    if err != nil {
        log.Printf("Failed to create API request: %v", err)
        return
    }
    
    apiReq.Header.Set("Content-Type", "application/json")
    apiReq.Header.Set("X-Tenant-ID", config.TenantID)
    apiReq.Header.Set("X-API-Key", config.APIKey)
    
    resp, err := httpClient.Do(apiReq)
    if err != nil {
        log.Printf("API request failed: %v", err)
        return
    }
    defer resp.Body.Close()
    
    if resp.StatusCode != http.StatusOK {
        body, _ := io.ReadAll(resp.Body)
        log.Printf("API request failed with status %d: %s", resp.StatusCode, string(body))
        return
    }
    
    var apiResp InferenceResponse
    if err := json.NewDecoder(resp.Body).Decode(&apiResp); err != nil {
        log.Printf("Failed to parse API response: %v", err)
        return
    }
    
    // Send response back to client
    response, _ := json.Marshal(map[string]interface{}{
        "inference_id":      apiResp.InferenceID,
        "encrypted_result":  apiResp.EncryptedResult,
        "processing_time_ms": apiResp.ProcessingTimeMs,
        "attestation_hash":   apiResp.AttestationHash,
    })
    
    if _, err := conn.Write(response); err != nil {
        log.Printf("Failed to send response: %v", err)
    }
    
    log.Printf("Inference completed successfully: %s", apiResp.InferenceID)
}

func encryptPayload(data map[string]interface{}) (EncryptedPayload, error) {
    // Generate random salt and IV
    salt := make([]byte, 16)
    if _, err := rand.Read(salt); err != nil {
        return EncryptedPayload{}, fmt.Errorf("failed to generate salt: %v", err)
    }
    
    iv := make([]byte, 12)
    if _, err := rand.Read(iv); err != nil {
        return EncryptedPayload{}, fmt.Errorf("failed to generate IV: %v", err)
    }
    
    // Parse encryption key
    encryptionKeyBytes, err := base64.StdEncoding.DecodeString(config.EncryptionKey)
    if err != nil {
        return EncryptedPayload{}, fmt.Errorf("invalid encryption key: %v", err)
    }
    
    // Derive key using PBKDF2
    derivedKey := pbkdf2.Key(encryptionKeyBytes, salt, ENCRYPTION_ITERATIONS, 32, sha256.New)
    
    // Serialize data
    dataBytes, err := json.Marshal(data)
    if err != nil {
        return EncryptedPayload{}, fmt.Errorf("failed to serialize data: %v", err)
    }
    
    // Encrypt using AES-GCM
    block, err := aes.NewCipher(derivedKey)
    if err != nil {
        return EncryptedPayload{}, fmt.Errorf("failed to create cipher: %v", err)
    }
    
    aesGCM, err := cipher.NewGCM(block)
    if err != nil {
        return EncryptedPayload{}, fmt.Errorf("failed to create GCM: %v", err)
    }
    
    ciphertext := aesGCM.Seal(iv, iv, dataBytes, nil)
    
    return EncryptedPayload{
        Payload:        base64.StdEncoding.EncodeToString(ciphertext),
        Algorithm:      "AES-256-GCM",
        KeyDerivation:  "PBKDF2-SHA256",
        Salt:           base64.StdEncoding.EncodeToString(salt),
        IV:             base64.StdEncoding.EncodeToString(iv),
        Metadata: map[string]string{
            "tenant_id":      config.TenantID,
            "timestamp":      time.Now().UTC().Format(time.RFC3339),
            "organization":   config.OrganizationName,
            "tee_type":       config.TEEType,
        },
    }, nil
}
