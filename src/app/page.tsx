"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { CodeBlock } from "@/components/ui/code-block";
import { Shield, Zap, Users, Lock, Globe, Database, CheckCircle } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";

export default function Home() {
  const [activeTab, setActiveTab] = useState("overview");
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  const handleGetStarted = () => {
    if (isAuthenticated) {
      router.push("/dashboard");
    } else {
      router.push("/auth/register");
    }
  };

  const handleViewDocumentation = () => {
    router.push("/docs");
  };

  const handleCreateAccount = () => {
    router.push("/auth/register");
  };

  const handleContactSales = () => {
    // For now, navigate to a contact page or show a modal
    router.push("/contact");
  };

  const features = [
    {
      icon: Shield,
      title: "Zero-Knowledge Privacy",
      description: "End-to-end encryption with Trusted Execution Environments (TEEs) ensuring your data never leaves encrypted state."
    },
    {
      icon: Zap,
      title: "High Performance",
      description: "Sub-100ms inference latency with auto-scaling infrastructure optimized for AI workloads."
    },
    {
      icon: Users,
      title: "Multi-Tenant Architecture",
      description: "Complete tenant isolation with dedicated resources and customizable compliance requirements."
    },
    {
      icon: Lock,
      title: "Enterprise Security",
      description: "SOC 2, HIPAA, and GDPR compliant with tamper-evident audit logging and remote attestation."
    },
    {
      icon: Globe,
      title: "Global Scale",
      description: "Multi-region deployment with automatic failover and data locality optimization."
    },
    {
      icon: Database,
      title: "Rich API Ecosystem",
      description: "RESTful APIs, SDKs for multiple languages, and comprehensive developer documentation."
    }
  ];

  const apiExamples = [
    {
      language: "Python",
      code: `import requests
import json

# Initialize client
api_key = "your-api-key"
tenant_id = "your-tenant-id"
base_url = "https://api.privateai.cloud"

# Encrypt your data (using our SDK)
from privateai_sdk import PrivateAIClient
client = PrivateAIClient(api_key, tenant_id)

# Make inference request
data = {"text": "Analyze this sentiment"}
response = client.inference(
    model="sentiment-analysis-v1",
    data=data
)

print(f"Result: {response.encrypted_result}")
print(f"Attestation: {response.attestation_hash}")`
    },
    {
      language: "JavaScript",
      code: `import { PrivateAIClient } from '@privateai/sdk';

// Initialize client
const client = new PrivateAIClient({
  apiKey: 'your-api-key',
  tenantId: 'your-tenant-id'
});

// Make inference request
const data = { text: 'Analyze this sentiment' };
const response = await client.inference({
  model: 'sentiment-analysis-v1',
  data: data
});

console.log('Result:', response.encryptedResult);
console.log('Attestation:', response.attestationHash);`
    },
    {
      language: "cURL",
      code: `curl -X POST https://api.privateai.cloud/v1/inference \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: your-api-key" \\
  -H "X-Tenant-ID: your-tenant-id" \\
  -d '{
    "model": "sentiment-analysis-v1",
    "encrypted_payload": {
      "payload": "base64-encoded-encrypted-data",
      "algorithm": "AES-256-GCM",
      "key_derivation": "PBKDF2-SHA256",
      "salt": "base64-salt",
      "iv": "base64-iv"
    },
    "request_metadata": {
      "priority": "normal"
    }
  }'`
    }
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-800">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <div className="container mx-auto px-4 py-24">
          <div className="text-center">
            <Badge variant="secondary" className="mb-4">
              Enterprise-Grade Private AI
            </Badge>
            <h1 className="text-5xl md:text-7xl font-bold mb-6 bg-gradient-to-r from-blue-400 to-purple-600 bg-clip-text text-transparent">
              Multi-Tenant Private-AI API Platform
            </h1>
            <p className="text-xl md:text-2xl text-slate-300 mb-8 max-w-3xl mx-auto">
              Offer your customers zero-knowledge AI inference with complete privacy. 
              Encrypted payloads → TEE inference → Encrypted results.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button size="lg" className="bg-blue-600 hover:bg-blue-700" onClick={handleGetStarted}>
                Get Started
              </Button>
              <Button size="lg" variant="outline" onClick={handleViewDocumentation}>
                View Documentation
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-24">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold mb-4">Why Choose Our Platform?</h2>
            <p className="text-xl text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">
              Built for enterprises that demand the highest levels of security, privacy, and performance.
            </p>
          </div>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, index) => (
              <Card key={index} className="border-0 shadow-lg hover:shadow-xl transition-shadow">
                <CardHeader>
                  <feature.icon className="w-12 h-12 text-blue-600 mb-4" />
                  <CardTitle className="text-xl">{feature.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-base">
                    {feature.description}
                  </CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* API Integration Section */}
      <section className="py-24 bg-slate-50 dark:bg-slate-900">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold mb-4">Simple Integration</h2>
            <p className="text-xl text-slate-600 dark:text-slate-400">
              Get started in minutes with our SDKs and comprehensive API documentation.
            </p>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="max-w-4xl mx-auto">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="python">Python</TabsTrigger>
              <TabsTrigger value="javascript">JavaScript</TabsTrigger>
              <TabsTrigger value="curl">cURL</TabsTrigger>
            </TabsList>
            
            {apiExamples.map((example) => (
              <TabsContent key={example.language} value={example.language.toLowerCase()}>
                <Card>
                  <CardHeader>
                    <CardTitle>{example.language} Example</CardTitle>
                    <CardDescription>
                      Complete example of how to integrate with our Private-AI API
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <CodeBlock language={example.language.toLowerCase()} code={example.code} />
                  </CardContent>
                </Card>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>

      {/* Monetization Section */}
      <section className="py-24 bg-slate-50 dark:bg-slate-900">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold mb-4">Simple, Transparent Pricing</h2>
            <p className="text-xl text-slate-600 dark:text-slate-400">
              Scale your AI usage with flexible plans designed for businesses of all sizes
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {/* Free Plan */}
            <Card className="border-2 hover:border-blue-200 transition-colors">
              <CardHeader className="text-center">
                <CardTitle className="text-2xl">Free</CardTitle>
                <CardDescription>Perfect for getting started</CardDescription>
                <div className="text-4xl font-bold">$0<span className="text-lg font-normal text-slate-500">/month</span></div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 mb-6">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>1,000 inferences/month</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>1 API key</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Basic models</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Community support</span>
                  </li>
                </ul>
                <Button className="w-full" variant="outline" onClick={handleGetStarted}>
                  Get Started
                </Button>
              </CardContent>
            </Card>

            {/* Starter Plan */}
            <Card className="border-2 border-blue-500 hover:border-blue-600 transition-colors relative">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <Badge className="bg-blue-500">Most Popular</Badge>
              </div>
              <CardHeader className="text-center">
                <CardTitle className="text-2xl">Starter</CardTitle>
                <CardDescription>For growing teams</CardDescription>
                <div className="text-4xl font-bold">$99<span className="text-lg font-normal text-slate-500">/month</span></div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 mb-6">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>10,000 inferences/month</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>5 API keys</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>All models</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Priority support</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Basic analytics</span>
                  </li>
                </ul>
                <Button className="w-full bg-blue-600 hover:bg-blue-700" onClick={handleContactSales}>
                  Start Free Trial
                </Button>
              </CardContent>
            </Card>

            {/* Enterprise Plan */}
            <Card className="border-2 hover:border-purple-200 transition-colors">
              <CardHeader className="text-center">
                <CardTitle className="text-2xl">Enterprise</CardTitle>
                <CardDescription>For large organizations</CardDescription>
                <div className="text-4xl font-bold">Custom</div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 mb-6">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Unlimited inferences</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Unlimited API keys</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Custom models</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>24/7 dedicated support</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Advanced analytics</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>SLA guarantee</span>
                  </li>
                </ul>
                <Button className="w-full" onClick={handleContactSales}>
                  Contact Sales
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="text-center mt-12">
            <p className="text-slate-600 dark:text-slate-400 mb-4">
              All plans include end-to-end encryption, TEE security, and compliance features
            </p>
            <div className="flex justify-center gap-8 text-sm text-slate-500">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                SOC 2 Compliant
              </div>
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                GDPR Ready
              </div>
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                HIPAA Available
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 bg-blue-600 text-white">
        <div className="container mx-auto px-4 text-center">
          <h2 className="text-4xl font-bold mb-4">Ready to Get Started?</h2>
          <p className="text-xl mb-8 max-w-2xl mx-auto">
            Join enterprises worldwide who trust our platform for their private AI inference needs.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button size="lg" variant="secondary" onClick={handleCreateAccount}>
              Create Account
            </Button>
            <Button size="lg" variant="outline" className="border-white text-white hover:bg-white hover:text-blue-600" onClick={handleContactSales}>
              Contact Sales
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

// Code Block Component
function CodeBlock({ language, code }: { language: string; code: string }) {
  return (
    <pre className="bg-slate-900 text-slate-100 p-6 rounded-lg overflow-x-auto">
      <code className={`language-${language}`}>{code}</code>
    </pre>
  );
}