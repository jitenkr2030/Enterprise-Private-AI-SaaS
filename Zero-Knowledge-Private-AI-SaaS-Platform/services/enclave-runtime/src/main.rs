/*
MPE Private-AI Enclave Runtime
Secure inference processing inside Trusted Execution Environment (TEE)
Enterprise-grade security for encrypted AI inference
*/

use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use base64::{Engine as _, engine::general_purpose};
use rand::Rng;

const ENCLAVE_MEMORY_LIMIT: usize = 8 * 1024 * 1024; // 8MB
const MAX_INFERENCE_TIME: Duration = Duration::from_secs(30);
const ATTESTATION_CHALLENGE = b"mpe-enclave-attestation-2025";

/// Enclave measurement and attestation data
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnclaveMeasurement {
    pub measurement: String,
    pub version: String,
    pub timestamp: String,
    pub tee_type: TEEType,
}

/// Trusted Execution Environment types
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum TEEType {
    SGX,
    Nitro,
    SEV,
}

/// Encrypted input payload
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptedPayload {
    pub payload: String,
    pub algorithm: String,
    pub key_derivation: String,
    pub salt: String,
    pub iv: String,
    pub metadata: HashMap<String, String>,
}

/// Inference request structure
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InferenceRequest {
    pub tenant_id: String,
    pub model_name: String,
    pub encrypted_payload: EncryptedPayload,
    pub request_metadata: HashMap<String, String>,
}

/// Inference response
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InferenceResponse {
    pub inference_id: String,
    pub encrypted_result: String,
    pub processing_time_ms: u64,
    pub attestation_hash: String,
}

/// Model registry (simplified for demo)
#[derive(Debug, Clone)]
pub struct ModelRegistry {
    pub models: HashMap<String, ModelInstance>,
}

#[derive(Debug, Clone)]
pub struct ModelInstance {
    pub name: String,
    pub version: String,
    pub model_path: String,
    pub input_schema: HashMap<String, String>,
    pub loaded_at: SystemTime,
}

/// Secure enclave state
pub struct EnclaveState {
    pub attestation_key: Vec<u8>,
    pub enclave_measurement: EnclaveMeasurement,
    pub model_registry: Arc<Mutex<ModelRegistry>>,
    pub inference_counter: Arc<Mutex<u64>>,
    pub started_at: SystemTime,
}

impl EnclaveState {
    pub fn new() -> Self {
        Self {
            attestation_key: Self::generate_attestation_key(),
            enclave_measurement: Self::generate_enclave_measurement(),
            model_registry: Arc::new(Mutex::new(ModelRegistry::new())),
            inference_counter: Arc::new(Mutex::new(0)),
            started_at: SystemTime::now(),
        }
    }

    fn generate_attestation_key() -> Vec<u8> {
        // In production, this would be derived from TEE-specific attestation
        let mut key = vec![0u8; 32];
        rand::thread_rng().fill(&mut key[..]);
        key
    }

    fn generate_enclave_measurement() -> EnclaveMeasurement {
        EnclaveMeasurement {
            measurement: format!("{:x}", Sha256::new_with_reset().finalize()),
            version: "1.0.0".to_string(),
            timestamp: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_secs()
                .to_string(),
            tee_type: TEEType::Nitro, // Default for AWS
        }
    }
}

impl ModelRegistry {
    pub fn new() -> Self {
        let mut models = HashMap::new();
        
        // Load sample models (in production, these would be actual ML models)
        models.insert(
            "sentiment-analysis-v1".to_string(),
            ModelInstance {
                name: "sentiment-analysis-v1".to_string(),
                version: "1.0.0".to_string(),
                model_path: "/enclave/models/sentiment_model.onnx".to_string(),
                input_schema: {
                    let mut schema = HashMap::new();
                    schema.insert("text".to_string(), "string".to_string());
                    schema
                },
                loaded_at: SystemTime::now(),
            },
        );
        
        models.insert(
            "text-classification-v2".to_string(),
            ModelInstance {
                name: "text-classification-v2".to_string(),
                version: "2.1.0".to_string(),
                model_path: "/enclave/models/classification_model.onnx".to_string(),
                input_schema: {
                    let mut schema = HashMap::new();
                    schema.insert("input_text".to_string(), "string".to_string());
                    schema.insert("max_length".to_string(), "integer".to_string());
                    schema
                },
                loaded_at: SystemTime::now(),
            },
        );
        
        Self { models }
    }
}

/// Main enclave entry point
fn main() -> io::Result<()> {
    println!("MPE Private-AI Enclave Runtime starting...");
    println!("Initializing Trusted Execution Environment...");

    let enclave_state = Arc::new(EnclaveState::new());
    
    // Perform self-attestation
    if let Err(e) = perform_self_attestation(&enclave_state) {
        eprintln!("Self-attestation failed: {}", e);
        std::process::exit(1);
    }
    
    println!("Self-attestation successful");
    println!("Enclave measurement: {}", enclave_state.enclave_measurement.measurement);
    println!("TEE Type: {:?}", enclave_state.enclave_measurement.tee_type);

    // Start secure inference server
    start_inference_server(enclave_state)?;
    
    Ok(())
}

fn perform_self_attestation(enclave_state: &Arc<EnclaveState>) -> Result<(), String> {
    // Generate attestation challenge
    let challenge = ATTESTATION_CHALLENGE;
    
    // Create attestation report
    let attestation_data = format!(
        "measurement:{},timestamp:{},tee_type:{:?}",
        enclave_state.enclave_measurement.measurement,
        enclave_state.enclave_measurement.timestamp,
        enclave_state.enclave_measurement.tee_type
    );
    
    let mut hasher = Sha256::new_with_reset();
    hasher.update(&attestation_data);
    hasher.update(challenge);
    let attestation_hash = format!("{:x}", hasher.finalize());
    
    // Verify attestation (simplified - in production would use TEE-specific verification)
    if attestation_hash.len() == 0 {
        return Err("Invalid attestation".to_string());
    }
    
    println!("Generated attestation hash: {}", attestation_hash);
    Ok(())
}

fn start_inference_server(enclave_state: Arc<EnclaveState>) -> io::Result<()> {
    // Listen on localhost only (no network exposure)
    let listener = TcpListener::127.0.0.1:8001)?;
    println!("Enclave inference server started on 127.0.0.1:8001");

    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                let enclave_state = Arc::clone(&enclave_state);
                thread::spawn(move || {
                    handle_inference_request(stream, &enclave_state);
                });
            }
            Err(e) => {
                eprintln!("Connection failed: {}", e);
            }
        }
    }
    
    Ok(())
}

fn handle_inference_request(mut stream: TcpStream, enclave_state: &Arc<EnclaveState>) {
    println!("Processing inference request...");

    // Read request
    let mut buffer = vec![0u8; ENCLAVE_MEMORY_LIMIT];
    let bytes_read = match stream.read(&mut buffer) {
        Ok(n) => n,
        Err(e) => {
            eprintln!("Failed to read request: {}", e);
            return;
        }
    };

    if bytes_read == 0 {
        return;
    }

    let request: Result<InferenceRequest, _> = serde_json::from_slice(&buffer[..bytes_read]);
    let request = match request {
        Ok(req) => req,
        Err(e) => {
            eprintln!("Invalid request format: {}", e);
            return;
        }
    };

    // Process inference
    let start_time = SystemTime::now();
    
    let response = match process_inference(request, enclave_state) {
        Ok(resp) => resp,
        Err(e) => {
            eprintln!("Inference failed: {}", e);
            return;
        }
    };

    let processing_time = start_time.elapsed().unwrap();
    
    // Send response
    let response_json = serde_json::to_string(&response).unwrap();
    if let Err(e) = stream.write_all(response_json.as_bytes()) {
        eprintln!("Failed to send response: {}", e);
    }
    
    println!("Inference completed in {:?}", processing_time);
}

fn process_inference(
    request: InferenceRequest,
    enclave_state: &Arc<EnclaveState>
) -> Result<InferenceResponse, String> {
    // Verify request timeout
    let request_time = request.request_metadata.get("timestamp")
        .and_then(|t| t.parse::<u64>().ok())
        .unwrap_or(0);
    
    let current_time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    
    if current_time - request_time > MAX_INFERENCE_TIME.as_secs() {
        return Err("Request timeout".to_string());
    }

    // Decrypt payload
    let decrypted_data = decrypt_payload(&request.encrypted_payload, &request.tenant_id)?;
    
    // Get model instance
    let model_registry = enclave_state.model_registry.lock().unwrap();
    let model = model_registry.models.get(&request.model_name)
        .ok_or_else(|| format!("Model not found: {}", request.model_name))?;
    
    // Validate input schema
    validate_input_schema(&decrypted_data, &model.input_schema)?;
    
    // Run inference
    let inference_result = run_inference(&decrypted_data, &model)?;
    
    // Update counter
    {
        let mut counter = enclave_state.inference_counter.lock().unwrap();
        *counter += 1;
    }
    
    // Encrypt result
    let encrypted_result = encrypt_result(&inference_result, &request.tenant_id)?;
    
    // Generate inference ID and attestation hash
    let inference_id = generate_inference_id();
    let attestation_hash = generate_attestation_hash(enclave_state, &inference_id)?;
    
    Ok(InferenceResponse {
        inference_id,
        encrypted_result,
        processing_time_ms: 0, // Will be set by caller
        attestation_hash,
    })
}

fn decrypt_payload(payload: &EncryptedPayload, tenant_id: &str) -> Result<serde_json::Value, String> {
    // Decode base64 components
    let ciphertext = general_purpose::STANDARD.decode(&payload.payload)
        .map_err(|e| format!("Failed to decode payload: {}", e))?;
    
    let salt = general_purpose::STANDARD.decode(&payload.salt)
        .map_err(|e| format!("Failed to decode salt: {}", e))?;
    
    let iv = general_purpose::STANDARD.decode(&payload.iv)
        .map_err(|e| format!("Failed to decode IV: {}", e))?;

    // Derive decryption key (simplified - would use proper key derivation in production)
    let mut key_material = Vec::new();
    key_material.extend_from_slice(tenant_id.as_bytes());
    key_material.extend_from_slice(&salt);
    
    let derived_key = Sha256::new_with_reset()
        .chain_update(&key_material)
        .finalize();
    
    // Decrypt
    let key = Key::<Aes256Gcm>::from_slice(&derived_key);
    let cipher = Aes256Gcm::new(key);
    let nonce = Nonce::from_slice(&iv);
    
    let plaintext = cipher.decrypt(nonce, ciphertext.as_ref())
        .map_err(|e| format!("Decryption failed: {}", e))?;
    
    // Parse JSON
    let result: serde_json::Value = serde_json::from_slice(&plaintext)
        .map_err(|e| format!("Failed to parse decrypted data: {}", e))?;
    
    Ok(result)
}

fn validate_input_schema(
    data: &serde_json::Value,
    schema: &HashMap<String, String>
) -> Result<(), String> {
    // Simplified schema validation
    for (field, expected_type) in schema {
        if !data.get(field).is_some() {
            return Err(format!("Missing required field: {}", field));
        }
        
        let value_type = match data.get(field) {
            Some(serde_json::Value::String(_)) => "string",
            Some(serde_json::Value::Number(_)) => "number",
            Some(serde_json::Value::Bool(_)) => "boolean",
            Some(serde_json::Value::Array(_)) => "array",
            Some(serde_json::Value::Object(_)) => "object",
            None => return Err(format!("Missing field: {}", field)),
            _ => "unknown",
        };
        
        if value_type != expected_type {
            return Err(format!(
                "Field {} has type {}, expected {}",
                field, value_type, expected_type
            ));
        }
    }
    
    Ok(())
}

fn run_inference(
    data: &serde_json::Value,
    model: &ModelInstance
) -> Result<serde_json::Value, String> {
    // This is a placeholder for actual ML inference
    // In production, this would load ONNX/PyTorch models and run inference
    
    match model.name.as_str() {
        "sentiment-analysis-v1" => {
            // Simple sentiment analysis simulation
            let text = data.get("text")
                .and_then(|v| v.as_str())
                .ok_or("Missing text field")?;
            
            let sentiment = if text.to_lowercase().contains("good") || 
                             text.to_lowercase().contains("great") ||
                             text.to_lowercase().contains("excellent") {
                "positive"
            } else if text.to_lowercase().contains("bad") ||
                      text.to_lowercase().contains("terrible") ||
                      text.to_lowercase().contains("awful") {
                "negative"
            } else {
                "neutral"
            };
            
            Ok(serde_json::json!({
                "sentiment": sentiment,
                "confidence": 0.85,
                "model_used": model.name,
                "inference_metadata": {
                    "model_version": model.version,
                    "processed_at": SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap()
                        .as_secs()
                }
            }))
        }
        "text-classification-v2" => {
            // Simple classification simulation
            let input_text = data.get("input_text")
                .and_then(|v| v.as_str())
                .ok_or("Missing input_text field")?;
            
            let classification = if input_text.len() < 10 {
                "short"
            } else if input_text.len() < 50 {
                "medium"
            } else {
                "long"
            };
            
            Ok(serde_json::json!({
                "classification": classification,
                "category": "length",
                "model_used": model.name,
                "inference_metadata": {
                    "model_version": model.version,
                    "input_length": input_text.len(),
                    "processed_at": SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap()
                        .as_secs()
                }
            }))
        }
        _ => Err(format!("Unknown model: {}", model.name)),
    }
}

fn encrypt_result(result: &serde_json::Value, tenant_id: &str) -> Result<String, String> {
    // Serialize result
    let plaintext = serde_json::to_vec(result)
        .map_err(|e| format!("Failed to serialize result: {}", e))?;
    
    // Generate random salt and IV
    let salt: [u8; 16] = rand::thread_rng().gen();
    let iv: [u8; 12] = rand::thread_rng().gen();
    
    // Derive key
    let mut key_material = Vec::new();
    key_material.extend_from_slice(tenant_id.as_bytes());
    key_material.extend_from_slice(&salt);
    
    let derived_key = Sha256::new_with_reset()
        .chain_update(&key_material)
        .finalize();
    
    // Encrypt
    let key = Key::<Aes256Gcm>::from_slice(&derived_key);
    let cipher = Aes256Gcm::new(key);
    let nonce = Nonce::from_slice(&iv);
    
    let ciphertext = cipher.encrypt(nonce, plaintext.as_ref())
        .map_err(|e| format!("Encryption failed: {}", e))?;
    
    // Combine IV and ciphertext
    let mut encrypted_data = Vec::new();
    encrypted_data.extend_from_slice(&iv);
    encrypted_data.extend_from_slice(&ciphertext);
    
    Ok(general_purpose::STANDARD.encode(&encrypted_data))
}

fn generate_inference_id() -> String {
    format!(
        "inf_{}_{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis(),
        rand::thread_rng().gen_range(1000..9999)
    )
}

fn generate_attestation_hash(
    enclave_state: &Arc<EnclaveState>,
    inference_id: &str
) -> Result<String, String> {
    let mut hasher = Sha256::new_with_reset();
    
    hasher.update(&enclave_state.enclave_measurement.measurement);
    hasher.update(inference_id.as_bytes());
    hasher.update(&enclave_state.attestation_key);
    
    Ok(format!("{:x}", hasher.finalize()))
}

// Safety: This function would integrate with actual TEE attestation in production
#[allow(dead_code)]
fn verify_enclave_integrity() -> Result<(), String> {
    // In production, this would use TEE-specific attestation mechanisms
    // like Intel SGX quote verification, AWS Nitro attestation, etc.
    
    // For now, just simulate successful verification
    Ok(())
}
