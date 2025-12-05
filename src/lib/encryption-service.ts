import { crypto } from 'crypto';

export interface EncryptedPayload {
  payload: string; // base64 encoded encrypted data
  algorithm: string;
  keyDerivation: string;
  salt: string; // base64 encoded
  iv: string; // base64 encoded
  metadata?: {
    timestamp: string;
    version: string;
    [key: string]: any;
  };
}

export interface EncryptionResult {
  encryptedPayload: EncryptedPayload;
  attestationHash?: string;
}

export interface DecryptionResult {
  data: any;
  verified: boolean;
  attestationValid?: boolean;
}

export class EncryptionService {
  private static readonly ALGORITHM = 'AES-256-GCM';
  private static readonly KEY_DERIVATION = 'PBKDF2-SHA256';
  private static readonly ITERATIONS = 100000;
  private static readonly KEY_LENGTH = 32; // 256 bits
  private static readonly IV_LENGTH = 12; // 96 bits for GCM

  /**
   * Encrypt data using AES-256-GCM with PBKDF2 key derivation
   */
  static async encrypt(data: any, encryptionKey: string): Promise<EncryptionResult> {
    try {
      // Generate random salt and IV
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(this.IV_LENGTH));

      // Derive key using PBKDF2
      const key = await this.deriveKey(encryptionKey, salt);

      // Serialize data
      const dataBytes = new TextEncoder().encode(JSON.stringify(data));

      // Encrypt data
      const encryptedData = await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: iv,
        },
        key,
        dataBytes
      );

      // Combine encrypted data and authentication tag
      const encryptedArray = new Uint8Array(encryptedData);
      const result = new Uint8Array(encryptedArray.length + 16); // 16 bytes for tag
      result.set(encryptedArray);
      
      // Get authentication tag
      const tag = await crypto.subtle.sign(
        { name: 'AES-GCM' },
        key,
        dataBytes
      );
      result.set(new Uint8Array(tag), encryptedArray.length);

      return {
        encryptedPayload: {
          payload: Buffer.from(result).toString('base64'),
          algorithm: this.ALGORITHM,
          keyDerivation: this.KEY_DERIVATION,
          salt: Buffer.from(salt).toString('base64'),
          iv: Buffer.from(iv).toString('base64'),
          metadata: {
            timestamp: new Date().toISOString(),
            version: '1.0',
          },
        },
        attestationHash: this.generateAttestationHash(),
      };
    } catch (error) {
      console.error('Encryption error:', error);
      throw new Error('Failed to encrypt data');
    }
  }

  /**
   * Decrypt data using AES-256-GCM with PBKDF2 key derivation
   */
  static async decrypt(encryptedPayload: EncryptedPayload, encryptionKey: string): Promise<DecryptionResult> {
    try {
      // Validate payload structure
      if (!this.validateEncryptedPayload(encryptedPayload)) {
        throw new Error('Invalid encrypted payload structure');
      }

      // Parse components
      const salt = Buffer.from(encryptedPayload.salt, 'base64');
      const iv = Buffer.from(encryptedPayload.iv, 'base64');
      const encryptedData = Buffer.from(encryptedPayload.payload, 'base64');

      // Derive key
      const key = await this.deriveKey(encryptionKey, salt);

      // Split encrypted data and authentication tag
      const ciphertext = encryptedData.slice(0, -16);
      const tag = encryptedData.slice(-16);

      // Decrypt data
      const decryptedData = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv,
          tag: tag,
        },
        key,
        ciphertext
      );

      // Parse decrypted data
      const decoder = new TextDecoder();
      const data = JSON.parse(decoder.decode(decryptedData));

      // Verify attestation if present
      const attestationValid = encryptedPayload.metadata?.attestationHash 
        ? await this.verifyAttestation(encryptedPayload.metadata.attestationHash)
        : undefined;

      return {
        data,
        verified: true,
        attestationValid,
      };
    } catch (error) {
      console.error('Decryption error:', error);
      throw new Error('Failed to decrypt data');
    }
  }

  /**
   * Derive encryption key using PBKDF2
   */
  private static async deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
    const encoder = new TextEncoder();
    const passwordData = encoder.encode(password);

    const key = await crypto.subtle.importKey(
      'raw',
      passwordData,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt,
        iterations: this.ITERATIONS,
        hash: 'SHA-256',
      },
      key,
      {
        name: 'AES-GCM',
        length: this.KEY_LENGTH * 8, // Convert to bits
      },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Validate encrypted payload structure
   */
  private static validateEncryptedPayload(payload: EncryptedPayload): boolean {
    return !!(
      payload.payload &&
      payload.algorithm &&
      payload.keyDerivation &&
      payload.salt &&
      payload.iv &&
      payload.algorithm === this.ALGORITHM &&
      payload.keyDerivation === this.KEY_DERIVATION
    );
  }

  /**
   * Generate attestation hash (simulated TEE attestation)
   */
  private static generateAttestationHash(): string {
    // In a real implementation, this would interact with TEE hardware
    // For now, we'll simulate it with a hash of the current timestamp
    const timestamp = Date.now().toString();
    const hash = crypto.createHash('sha256').update(timestamp).digest('hex');
    return `attest_${hash.substring(0, 16)}`;
  }

  /**
   * Verify attestation hash (simulated TEE attestation)
   */
  private static async verifyAttestation(attestationHash: string): Promise<boolean> {
    // In a real implementation, this would verify TEE hardware attestation
    // For now, we'll simulate basic validation
    return attestationHash.startsWith('attest_') && attestationHash.length === 22;
  }

  /**
   * Generate a secure encryption key for a tenant
   */
  static generateTenantEncryptionKey(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Buffer.from(array).toString('base64');
  }

  /**
   * Hash API key for storage (never store raw API keys)
   */
  static async hashApiKey(apiKey: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(apiKey);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Buffer.from(hashBuffer).toString('base64');
  }

  /**
   * Verify API key against hash
   */
  static async verifyApiKey(apiKey: string, hash: string): Promise<boolean> {
    const computedHash = await this.hashApiKey(apiKey);
    return computedHash === hash;
  }
}