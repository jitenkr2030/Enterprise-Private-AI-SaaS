"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { 
  BarChart3, 
  Key, 
  Settings, 
  Users, 
  Zap, 
  Shield, 
  AlertTriangle,
  CheckCircle,
  Clock,
  TrendingUp
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";

interface UsageMetrics {
  daily_inferences: number;
  monthly_inferences: number;
  quota_used: number;
  quota_limit: number;
  average_latency: number;
  uptime_percentage: number;
}

interface ApiKey {
  id: string;
  name: string;
  key: string;
  created_at: string;
  last_used: string;
  status: "active" | "revoked" | "expired";
}

interface Tenant {
  tenant_id: string;
  name: string;
  status: string;
  created_at: string;
  region: string;
  compliance_requirements: string[];
}

export default function Dashboard() {
  const [metrics, setMetrics] = useState<UsageMetrics>({
    daily_inferences: 0,
    monthly_inferences: 0,
    quota_used: 0,
    quota_limit: 10000,
    average_latency: 0,
    uptime_percentage: 99.9
  });

  const [apiKeys, setApiKeys] = useState<ApiKey[]>([
    {
      id: "1",
      name: "Production Key",
      key: "pk_live_...",
      created_at: "2024-01-15",
      last_used: "2024-01-20",
      status: "active"
    },
    {
      id: "2",
      name: "Development Key",
      key: "pk_test_...",
      created_at: "2024-01-10",
      last_used: "2024-01-19",
      status: "active"
    }
  ]);

  const [tenant, setTenant] = useState<Tenant>({
    tenant_id: "tenant_123",
    name: "Acme Corporation",
    status: "active",
    created_at: "2024-01-01",
    region: "us-east-1",
    compliance_requirements: ["GDPR", "SOC2"]
  });

  const router = useRouter();
  const { isAuthenticated, user, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push("/auth/login");
      return;
    }

    // Simulate loading metrics
    const loadMetrics = async () => {
      // In a real app, this would fetch from your API
      setMetrics({
        daily_inferences: 1247,
        monthly_inferences: 28456,
        quota_used: 2846,
        quota_limit: 10000,
        average_latency: 67,
        uptime_percentage: 99.95
      });
    };

    if (isAuthenticated) {
      loadMetrics();
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-slate-600 dark:text-slate-400">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null; // Will redirect to login
  }

  const quotaPercentage = (metrics.quota_used / metrics.quota_limit) * 100;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Dashboard</h1>
          <p className="text-slate-600 dark:text-slate-400">
            Welcome back, {user?.name}! Manage your Private-AI API usage and settings
          </p>
        </div>

        {/* Status Cards */}
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Daily Inferences</CardTitle>
              <Zap className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.daily_inferences.toLocaleString()}</div>
              <p className="text-xs text-muted-foreground">
                +12% from yesterday
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Monthly Usage</CardTitle>
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.monthly_inferences.toLocaleString()}</div>
              <p className="text-xs text-muted-foreground">
                {quotaPercentage.toFixed(1)}% of quota used
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg Latency</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.average_latency}ms</div>
              <p className="text-xs text-muted-foreground">
                -5ms from last week
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Uptime</CardTitle>
              <Shield className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.uptime_percentage}%</div>
              <p className="text-xs text-muted-foreground">
                Last 30 days
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Main Content Tabs */}
        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="api-keys">API Keys</TabsTrigger>
            <TabsTrigger value="usage">Usage</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            {/* Tenant Information */}
            <Card>
              <CardHeader>
                <CardTitle>Tenant Information</CardTitle>
                <CardDescription>
                  Your organization details and compliance status
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h4 className="font-semibold mb-2">Organization Details</h4>
                    <div className="space-y-2 text-sm">
                      <div><span className="font-medium">Name:</span> {tenant.name}</div>
                      <div><span className="font-medium">Tenant ID:</span> {tenant.tenant_id}</div>
                      <div><span className="font-medium">Region:</span> {tenant.region}</div>
                      <div><span className="font-medium">Status:</span> 
                        <Badge variant="secondary" className="ml-2">
                          <CheckCircle className="w-3 h-3 mr-1" />
                          {tenant.status}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <div>
                    <h4 className="font-semibold mb-2">Compliance</h4>
                    <div className="space-y-2">
                      {tenant.compliance_requirements.map((req) => (
                        <Badge key={req} variant="outline">
                          {req}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Usage Quota */}
            <Card>
              <CardHeader>
                <CardTitle>Usage Quota</CardTitle>
                <CardDescription>
                  Monitor your monthly inference quota
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span>{metrics.quota_used.toLocaleString()} of {metrics.quota_limit.toLocaleString()} inferences</span>
                      <span>{quotaPercentage.toFixed(1)}%</span>
                    </div>
                    <Progress value={quotaPercentage} className="h-2" />
                  </div>
                  {quotaPercentage > 80 && (
                    <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span className="text-sm text-amber-800 dark:text-amber-200">
                        You're approaching your monthly quota. Consider upgrading your plan.
                      </span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="api-keys" className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <div>
                    <CardTitle>API Keys</CardTitle>
                    <CardDescription>
                      Manage your API keys for accessing the Private-AI platform
                    </CardDescription>
                  </div>
                  <Button>
                    <Key className="w-4 h-4 mr-2" />
                    Create New Key
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {apiKeys.map((apiKey) => (
                    <div key={apiKey.id} className="flex items-center justify-between p-4 border rounded-lg">
                      <div className="flex items-center space-x-4">
                        <Key className="h-5 w-5 text-slate-400" />
                        <div>
                          <h4 className="font-medium">{apiKey.name}</h4>
                          <p className="text-sm text-slate-500">{apiKey.key}</p>
                          <p className="text-xs text-slate-400">
                            Created: {apiKey.created_at} • Last used: {apiKey.last_used}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Badge variant={apiKey.status === "active" ? "default" : "secondary"}>
                          {apiKey.status}
                        </Badge>
                        <Button variant="outline" size="sm">
                          Revoke
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="usage" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Usage Analytics</CardTitle>
                <CardDescription>
                  Detailed usage statistics and trends
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h4 className="font-semibold mb-4">Usage Trends</h4>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Daily Average</span>
                        <span className="font-medium">{(metrics.monthly_inferences / 30).toFixed(0)} inferences</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Peak Hour</span>
                        <span className="font-medium">2:00 PM - 4:00 PM</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Most Used Model</span>
                        <span className="font-medium">sentiment-analysis-v1</span>
                      </div>
                    </div>
                  </div>
                  <div>
                    <h4 className="font-semibold mb-4">Performance Metrics</h4>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm">P50 Latency</span>
                        <span className="font-medium">45ms</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">P95 Latency</span>
                        <span className="font-medium">89ms</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm">Success Rate</span>
                        <span className="font-medium">99.98%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="settings" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Quick Settings</CardTitle>
                <CardDescription>
                  Common settings and configuration options
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  <div>
                    <h4 className="font-semibold mb-3">Security Settings</h4>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">Require Attestation</p>
                          <p className="text-sm text-slate-500">Verify TEE integrity for each inference</p>
                        </div>
                        <Button variant="outline" size="sm">Configure</Button>
                      </div>
                      <div className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">IP Whitelist</p>
                          <p className="text-sm text-slate-500">Restrict API access to specific IPs</p>
                        </div>
                        <Button variant="outline" size="sm">Configure</Button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-semibold mb-3">Notification Preferences</h4>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">Usage Alerts</p>
                          <p className="text-sm text-slate-500">Get notified at 80% quota usage</p>
                        </div>
                        <Button variant="outline" size="sm">Configure</Button>
                      </div>
                      <div className="flex items-center justify-between p-3 border rounded-lg">
                        <div>
                          <p className="font-medium">Security Alerts</p>
                          <p className="text-sm text-slate-500">Receive security incident notifications</p>
                        </div>
                        <Button variant="outline" size="sm">Configure</Button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t">
                    <Button className="w-full">
                      <Settings className="w-4 h-4 mr-2" />
                      View All Settings
                    </Button>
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