"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { CodeBlock } from "@/components/ui/code-block";
import { 
  BookOpen, 
  Code, 
  Shield, 
  Zap, 
  Key, 
  Users,
  CheckCircle,
  AlertCircle,
  Copy
} from "lucide-react";

interface ApiEndpoint {
  method: string;
  path: string;
  description: string;
  parameters: Array<{
    name: string;
    type: string;
    required: boolean;
    description: string;
  }>;
  response: {
    status: number;
    description: string;
    example: any;
  };
}

interface ApiModel {
  name: string;
  description: string;
  input_schema: any;
  max_input_size: number;
  pricing_tier: string;
  category: string;
}

export default function Documentation() {
  const [activeTab, setActiveTab] = useState("overview");

  const apiEndpoints: ApiEndpoint[] = [
    {
      method: "POST",
      path: "/v1/inference",
      description: "Submit an encrypted inference request to the platform",
      parameters: [
        {
          name: "model",
          type: "string",
          required: true,
          description: "Name of the model to use for inference"
        },
        {
          name: "encrypted_payload",
          type: "object",
          required: true,
          description: "Encrypted data payload with algorithm information"
        },
        {
          name: "request_metadata",
          type: "object",
          required: false,
          description: "Additional metadata for the request"
        }
      ],
      response: {
        status: 200,
        description: "Successful inference response",
        example: {
          inference_id: "inf_123456789",
          encrypted_result: "base64-encoded-encrypted-result",
          processing_time_ms: 67,
          attestation_hash: "attest_abc123"
        }
      }
    },
    {
      method: "GET",
      path: "/v1/models",
      description: "List available models for the tenant",
      parameters: [],
      response: {
        status: 200,
        description: "List of available models",
        example: {
          models: [
            {
              name: "sentiment-analysis-v1",
              description: "Sentiment analysis for customer feedback",
              input_schema: { text: "string" },
              max_input_size: 10000,
              pricing_tier: "standard"
            }
          ],
          total_count: 1,
          timestamp: "2024-01-20T10:00:00Z"
        }
      }
    },
    {
      method: "POST",
      path: "/v1/tenants",
      description: "Create a new tenant account",
      parameters: [
        {
          name: "name",
          type: "string",
          required: true,
          description: "Organization name"
        },
        {
          name: "contact_email",
          type: "string",
          required: true,
          description: "Contact email address"
        },
        {
          name: "region",
          type: "string",
          required: true,
          description: "Preferred region for deployment"
        }
      ],
      response: {
        status: 201,
        description: "Tenant created successfully",
        example: {
          tenant_id: "tenant_123456789",
          name: "Acme Corporation",
          status: "provisioning",
          created_at: "2024-01-20T10:00:00Z",
          region: "us-east-1"
        }
      }
    }
  ];

  const apiModels: ApiModel[] = [
    {
      name: "sentiment-analysis-v1",
      description: "Advanced sentiment analysis for customer feedback and reviews",
      input_schema: { text: "string" },
      max_input_size: 10000,
      pricing_tier: "standard",
      category: "NLP"
    },
    {
      name: "text-classification-v2",
      description: "Multi-class text classification with custom categories",
      input_schema: { 
        input_text: "string",
        max_length: "integer"
      },
      max_input_size: 50000,
      pricing_tier: "premium",
      category: "NLP"
    },
    {
      name: "entity-recognition-v1",
      description: "Named entity recognition for people, places, and organizations",
      input_schema: { text: "string" },
      max_input_size: 15000,
      pricing_tier: "standard",
      category: "NLP"
    },
    {
      name: "text-embedding-v1",
      description: "Generate high-quality text embeddings for semantic search",
      input_schema: { text: "string" },
      max_input_size: 8000,
      pricing_tier: "standard",
      category: "Embeddings"
    }
  ];

  const authenticationExamples = [
    {
      title: "API Key Authentication",
      description: "Include your API key in the request headers",
      code: `curl -X POST https://api.privateai.cloud/v1/inference \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: your-api-key-here" \\
  -H "X-Tenant-ID: your-tenant-id" \\
  -d '{"model": "sentiment-analysis-v1", ...}'`
    },
    {
      title: "Bearer Token Authentication",
      description: "Use JWT tokens for temporary access",
      code: `curl -X POST https://api.privateai.cloud/v1/inference \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer your-jwt-token" \\
  -d '{"model": "sentiment-analysis-v1", ...}'`
    }
  ];

  const encryptionExample = `import base64
import os
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

def encrypt_data(data: dict, encryption_key: str) -> dict:
    # Generate random salt and IV
    salt = os.urandom(16)
    iv = os.urandom(12)
    
    # Derive key using PBKDF2
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=100000,
    )
    key = kdf.derive(encryption_key.encode())
    
    # Encrypt data
    cipher = Cipher(algorithms.AES(key), modes.GCM(iv))
    encryptor = cipher.encryptor()
    
    # Serialize and encrypt data
    data_bytes = json.dumps(data).encode()
    ciphertext = encryptor.update(data_bytes) + encryptor.finalize()
    
    return {
        "payload": base64.b64encode(ciphertext + encryptor.tag).decode(),
        "algorithm": "AES-256-GCM",
        "key_derivation": "PBKDF2-SHA256",
        "salt": base64.b64encode(salt).decode(),
        "iv": base64.b64encode(iv).decode(),
        "metadata": {
            "timestamp": datetime.utcnow().isoformat(),
            "version": "1.0"
        }
    }`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold mb-2">API Documentation</h1>
          <p className="text-xl text-slate-600 dark:text-slate-400">
            Complete guide to integrating with the Multi-Tenant Private-AI Platform
          </p>
        </div>

        {/* Quick Start */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              Quick Start
            </CardTitle>
            <CardDescription>
              Get up and running in 5 minutes
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-3 gap-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-semibold">1</span>
                </div>
                <div>
                  <h4 className="font-semibold">Create Account</h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Sign up and get your API keys
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-semibold">2</span>
                </div>
                <div>
                  <h4 className="font-semibold">Install SDK</h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Use our SDK or make direct API calls
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-semibold">3</span>
                </div>
                <div>
                  <h4 className="font-semibold">Make Requests</h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Send encrypted data, get encrypted results
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Main Documentation Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="endpoints">Endpoints</TabsTrigger>
            <TabsTrigger value="models">Models</TabsTrigger>
            <TabsTrigger value="authentication">Auth</TabsTrigger>
            <TabsTrigger value="encryption">Encryption</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Shield className="h-5 w-5" />
                    Security First
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      End-to-end encryption
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Trusted Execution Environments
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Remote attestation
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Zero-knowledge architecture
                    </li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5" />
                    Multi-Tenant Features
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm">
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Complete tenant isolation
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Custom compliance requirements
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Per-tenant API keys
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      Usage monitoring and quotas
                    </li>
                  </ul>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Architecture Overview</CardTitle>
                <CardDescription>
                  How the Private-AI platform ensures your data stays private
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="grid md:grid-cols-4 gap-4 text-center">
                    <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                      <Key className="h-8 w-8 mx-auto mb-2 text-blue-600" />
                      <h4 className="font-semibold">Client Encryption</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Data encrypted before leaving client
                      </p>
                    </div>
                    <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                      <Shield className="h-8 w-8 mx-auto mb-2 text-green-600" />
                      <h4 className="font-semibold">TEE Processing</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Secure computation in enclaves
                      </p>
                    </div>
                    <div className="p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
                      <Zap className="h-8 w-8 mx-auto mb-2 text-purple-600" />
                      <h4 className="font-semibold">Attestation</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Verify enclave integrity
                      </p>
                    </div>
                    <div className="p-4 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                      <BookOpen className="h-8 w-8 mx-auto mb-2 text-orange-600" />
                      <h4 className="font-semibold">Encrypted Response</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Results returned encrypted
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="endpoints" className="space-y-6">
            {apiEndpoints.map((endpoint, index) => (
              <Card key={index}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Badge variant={endpoint.method === "POST" ? "default" : "secondary"}>
                          {endpoint.method}
                        </Badge>
                        {endpoint.path}
                      </CardTitle>
                      <CardDescription>{endpoint.description}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {endpoint.parameters.length > 0 && (
                    <div className="mb-4">
                      <h4 className="font-semibold mb-2">Parameters</h4>
                      <div className="space-y-2">
                        {endpoint.parameters.map((param, paramIndex) => (
                          <div key={paramIndex} className="flex items-center gap-2 text-sm">
                            <code className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
                              {param.name}
                            </code>
                            <Badge variant="outline" className="text-xs">
                              {param.type}
                            </Badge>
                            {param.required && (
                              <Badge variant="destructive" className="text-xs">
                                required
                              </Badge>
                            )}
                            <span className="text-slate-600 dark:text-slate-400">
                              {param.description}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  
                  <div>
                    <h4 className="font-semibold mb-2">Response Example</h4>
                    <CodeBlock language="json" code={JSON.stringify(endpoint.response.example, null, 2)} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="models" className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              {apiModels.map((model, index) => (
                <Card key={index}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle>{model.name}</CardTitle>
                      <Badge variant="outline">{model.pricing_tier}</Badge>
                    </div>
                    <CardDescription>{model.description}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div>
                        <span className="text-sm font-medium">Category:</span>
                        <Badge variant="secondary" className="ml-2">{model.category}</Badge>
                      </div>
                      <div>
                        <span className="text-sm font-medium">Max Input Size:</span>
                        <span className="ml-2 text-sm">{model.max_input_size.toLocaleString()} characters</span>
                      </div>
                      <div>
                        <span className="text-sm font-medium">Input Schema:</span>
                        <CodeBlock language="json" code={JSON.stringify(model.input_schema, null, 2)} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="authentication" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Authentication Methods</CardTitle>
                <CardDescription>
                  Secure ways to authenticate with the Private-AI API
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  {authenticationExamples.map((example, index) => (
                    <div key={index}>
                      <h4 className="font-semibold mb-2">{example.title}</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">
                        {example.description}
                      </p>
                      <CodeBlock language="bash" code={example.code} />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Security Best Practices</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-amber-600 mt-0.5" />
                    <div>
                      <h4 className="font-semibold">Keep API Keys Secret</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Never expose API keys in client-side code or public repositories
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-amber-600 mt-0.5" />
                    <div>
                      <h4 className="font-semibold">Use Environment Variables</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Store API keys in environment variables or secret management systems
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-amber-600 mt-0.5" />
                    <div>
                      <h4 className="font-semibold">Rotate Keys Regularly</h4>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Regularly rotate API keys and monitor usage for suspicious activity
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="encryption" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Data Encryption</CardTitle>
                <CardDescription>
                  How to encrypt your data before sending it to the API
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    All data sent to the Private-AI platform must be encrypted client-side using AES-256-GCM 
                    with PBKDF2 key derivation. This ensures that your data remains confidential even 
                    during processing.
                  </p>
                  
                  <div>
                    <h4 className="font-semibold mb-2">Encryption Example (Python)</h4>
                    <CodeBlock language="python" code={encryptionExample} />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Encryption Requirements</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h4 className="font-semibold mb-3">Required Fields</h4>
                    <div className="space-y-2 text-sm">
                      <div><code className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">payload</code> - Base64 encoded encrypted data</div>
                      <div><code className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">algorithm</code> - Must be "AES-256-GCM"</div>
                      <div><code className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">key_derivation</code> - Must be "PBKDF2-SHA256"</div>
                      <div><code className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">salt</code> - Base64 encoded salt</div>
                      <div><code className="bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">iv</code> - Base64 encoded initialization vector</div>
                    </div>
                  </div>
                  <div>
                    <h4 className="font-semibold mb-3">Security Parameters</h4>
                    <div className="space-y-2 text-sm">
                      <div>• Key derivation iterations: 100,000</div>
                      <div>• Salt size: 16 bytes</div>
                      <div>• IV size: 12 bytes</div>
                      <div>• Authentication tag size: 16 bytes</div>
                      <div>• Key size: 32 bytes (256 bits)</div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// Code Block Component
function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="sm"
        className="absolute top-2 right-2 z-10"
        onClick={copyToClipboard}
      >
        <Copy className="h-4 w-4" />
        {copied && <span className="ml-2 text-xs">Copied!</span>}
      </Button>
      <pre className="bg-slate-900 text-slate-100 p-6 rounded-lg overflow-x-auto">
        <code className={`language-${language}`}>{code}</code>
      </pre>
    </div>
  );
}