"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  User, 
  Shield, 
  Bell, 
  Key, 
  Globe, 
  Database,
  Save,
  Plus,
  Trash2,
  Copy,
  CheckCircle,
  AlertTriangle
} from "lucide-react";

interface UserProfile {
  name: string;
  email: string;
  organization: string;
  role: string;
  joinedAt: string;
}

interface SecuritySettings {
  twoFactorEnabled: boolean;
  apiKeyRotation: number;
  ipWhitelist: string[];
  sessionTimeout: number;
}

interface NotificationSettings {
  emailNotifications: boolean;
  webhookNotifications: boolean;
  quotaAlerts: boolean;
  securityAlerts: boolean;
  billingAlerts: boolean;
}

interface ApiKey {
  id: string;
  name: string;
  key: string;
  permissions: string[];
  createdAt: string;
  lastUsed: string;
  status: string;
}

export default function Settings() {
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: "John Doe",
    email: "john.doe@company.com",
    organization: "Acme Corporation",
    role: "Administrator",
    joinedAt: "2024-01-15"
  });

  const [securitySettings, setSecuritySettings] = useState<SecuritySettings>({
    twoFactorEnabled: false,
    apiKeyRotation: 90,
    ipWhitelist: ["192.168.1.1", "10.0.0.1"],
    sessionTimeout: 3600
  });

  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>({
    emailNotifications: true,
    webhookNotifications: false,
    quotaAlerts: true,
    securityAlerts: true,
    billingAlerts: true
  });

  const [apiKeys, setApiKeys] = useState<ApiKey[]>([
    {
      id: "1",
      name: "Production Key",
      key: "pk_live_...",
      permissions: ["inference:read", "inference:write"],
      createdAt: "2024-01-15",
      lastUsed: "2024-01-20",
      status: "active"
    },
    {
      id: "2",
      name: "Development Key",
      key: "pk_test_...",
      permissions: ["inference:read", "inference:write"],
      createdAt: "2024-01-10",
      lastUsed: "2024-01-19",
      status: "active"
    }
  ]);

  const [newApiKey, setNewApiKey] = useState({
    name: "",
    permissions: ["inference:read", "inference:write"]
  });

  const [isCreating, setIsCreating] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const handleSaveProfile = async () => {
    setSaveStatus("saving");
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 1000));
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2000);
    } catch (error) {
      setSaveStatus("error");
      setTimeout(() => setSaveStatus("idle"), 2000);
    }
  };

  const handleCreateApiKey = async () => {
    if (!newApiKey.name.trim()) return;
    
    setIsCreating(true);
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const newKey: ApiKey = {
        id: Date.now().toString(),
        name: newApiKey.name,
        key: `pk_${Math.random().toString(36).substr(2, 32)}`,
        permissions: newApiKey.permissions,
        createdAt: new Date().toISOString().split('T')[0],
        lastUsed: "Never",
        status: "active"
      };
      
      setApiKeys([...apiKeys, newKey]);
      setNewApiKey({ name: "", permissions: ["inference:read", "inference:write"] });
    } catch (error) {
      console.error("Failed to create API key:", error);
    } finally {
      setIsCreating(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 500));
      setApiKeys(apiKeys.map(key => 
        key.id === keyId ? { ...key, status: "revoked" } : key
      ));
    } catch (error) {
      console.error("Failed to revoke API key:", error);
    }
  };

  const handleCopyApiKey = (key: string) => {
    navigator.clipboard.writeText(key);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Settings</h1>
          <p className="text-slate-600 dark:text-slate-400">
            Manage your account, security, and API preferences
          </p>
        </div>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Main Settings */}
          <div className="lg:col-span-2">
            <Tabs defaultValue="profile" className="space-y-6">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="profile">Profile</TabsTrigger>
                <TabsTrigger value="security">Security</TabsTrigger>
                <TabsTrigger value="notifications">Notifications</TabsTrigger>
                <TabsTrigger value="api-keys">API Keys</TabsTrigger>
              </TabsList>

              <TabsContent value="profile" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <User className="h-5 w-5" />
                      Profile Information
                    </CardTitle>
                    <CardDescription>
                      Update your personal and organization information
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="name">Full Name</Label>
                        <Input
                          id="name"
                          value={userProfile.name}
                          onChange={(e) => setUserProfile({...userProfile, name: e.target.value})}
                        />
                      </div>
                      <div>
                        <Label htmlFor="email">Email Address</Label>
                        <Input
                          id="email"
                          type="email"
                          value={userProfile.email}
                          onChange={(e) => setUserProfile({...userProfile, email: e.target.value})}
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="organization">Organization</Label>
                      <Input
                        id="organization"
                        value={userProfile.organization}
                        onChange={(e) => setUserProfile({...userProfile, organization: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label htmlFor="role">Role</Label>
                      <Select value={userProfile.role} onValueChange={(value) => setUserProfile({...userProfile, role: value})}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Administrator">Administrator</SelectItem>
                          <SelectItem value="Developer">Developer</SelectItem>
                          <SelectItem value="Viewer">Viewer</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-center justify-between pt-4">
                      <div className="text-sm text-slate-500">
                        Member since {new Date(userProfile.joinedAt).toLocaleDateString()}
                      </div>
                      <Button onClick={handleSaveProfile} disabled={saveStatus === "saving"}>
                        {saveStatus === "saving" ? "Saving..." : 
                         saveStatus === "saved" ? (
                           <>
                             <CheckCircle className="h-4 w-4 mr-2" />
                             Saved
                           </>
                         ) : (
                           <>
                             <Save className="h-4 w-4 mr-2" />
                             Save Changes
                           </>
                         )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="security" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Shield className="h-5 w-5" />
                      Security Settings
                    </CardTitle>
                    <CardDescription>
                      Configure security options and access controls
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Two-Factor Authentication</h4>
                        <p className="text-sm text-slate-500">Add an extra layer of security to your account</p>
                      </div>
                      <Switch
                        checked={securitySettings.twoFactorEnabled}
                        onCheckedChange={(checked) => 
                          setSecuritySettings({...securitySettings, twoFactorEnabled: checked})
                        }
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="rotation">API Key Rotation (days)</Label>
                      <Select 
                        value={securitySettings.apiKeyRotation.toString()} 
                        onValueChange={(value) => 
                          setSecuritySettings({...securitySettings, apiKeyRotation: parseInt(value)})
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="30">30 days</SelectItem>
                          <SelectItem value="60">60 days</SelectItem>
                          <SelectItem value="90">90 days</SelectItem>
                          <SelectItem value="180">180 days</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="timeout">Session Timeout (seconds)</Label>
                      <Select 
                        value={securitySettings.sessionTimeout.toString()} 
                        onValueChange={(value) => 
                          setSecuritySettings({...securitySettings, sessionTimeout: parseInt(value)})
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1800">30 minutes</SelectItem>
                          <SelectItem value="3600">1 hour</SelectItem>
                          <SelectItem value="7200">2 hours</SelectItem>
                          <SelectItem value="14400">4 hours</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label>IP Whitelist</Label>
                      <div className="space-y-2">
                        {securitySettings.ipWhitelist.map((ip, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <Input value={ip} readOnly />
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const newWhitelist = [...securitySettings.ipWhitelist];
                                newWhitelist.splice(index, 1);
                                setSecuritySettings({...securitySettings, ipWhitelist: newWhitelist});
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSecuritySettings({
                              ...securitySettings,
                              ipWhitelist: [...securitySettings.ipWhitelist, ""]
                            });
                          }}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add IP Address
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="notifications" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Bell className="h-5 w-5" />
                      Notification Preferences
                    </CardTitle>
                    <CardDescription>
                      Configure how and when you receive notifications
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Email Notifications</h4>
                        <p className="text-sm text-slate-500">Receive notifications via email</p>
                      </div>
                      <Switch
                        checked={notificationSettings.emailNotifications}
                        onCheckedChange={(checked) => 
                          setNotificationSettings({...notificationSettings, emailNotifications: checked})
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Webhook Notifications</h4>
                        <p className="text-sm text-slate-500">Receive notifications via webhooks</p>
                      </div>
                      <Switch
                        checked={notificationSettings.webhookNotifications}
                        onCheckedChange={(checked) => 
                          setNotificationSettings({...notificationSettings, webhookNotifications: checked})
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Quota Alerts</h4>
                        <p className="text-sm text-slate-500">Get notified when approaching usage limits</p>
                      </div>
                      <Switch
                        checked={notificationSettings.quotaAlerts}
                        onCheckedChange={(checked) => 
                          setNotificationSettings({...notificationSettings, quotaAlerts: checked})
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Security Alerts</h4>
                        <p className="text-sm text-slate-500">Get notified about security events</p>
                      </div>
                      <Switch
                        checked={notificationSettings.securityAlerts}
                        onCheckedChange={(checked) => 
                          setNotificationSettings({...notificationSettings, securityAlerts: checked})
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Billing Alerts</h4>
                        <p className="text-sm text-slate-500">Get notified about billing events</p>
                      </div>
                      <Switch
                        checked={notificationSettings.billingAlerts}
                        onCheckedChange={(checked) => 
                          setNotificationSettings({...notificationSettings, billingAlerts: checked})
                        }
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="api-keys" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Key className="h-5 w-5" />
                      API Keys
                    </CardTitle>
                    <CardDescription>
                      Manage your API keys for accessing the Private-AI platform
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {/* Create New API Key */}
                    <div className="border rounded-lg p-4">
                      <h4 className="font-medium mb-3">Create New API Key</h4>
                      <div className="grid md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="key-name">Key Name</Label>
                          <Input
                            id="key-name"
                            placeholder="e.g., Production Key"
                            value={newApiKey.name}
                            onChange={(e) => setNewApiKey({...newApiKey, name: e.target.value})}
                          />
                        </div>
                        <div>
                          <Label htmlFor="permissions">Permissions</Label>
                          <Select 
                            value={newApiKey.permissions.join(",")} 
                            onValueChange={(value) => 
                              setNewApiKey({...newApiKey, permissions: value.split(",")})
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="inference:read,inference:write">Read & Write</SelectItem>
                              <SelectItem value="inference:read">Read Only</SelectItem>
                              <SelectItem value="inference:write">Write Only</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <Button 
                        onClick={handleCreateApiKey} 
                        disabled={!newApiKey.name.trim() || isCreating}
                        className="mt-3"
                      >
                        {isCreating ? "Creating..." : "Create API Key"}
                      </Button>
                    </div>

                    {/* Existing API Keys */}
                    <div>
                      <h4 className="font-medium mb-3">Your API Keys</h4>
                      <div className="space-y-3">
                        {apiKeys.map((apiKey) => (
                          <div key={apiKey.id} className="flex items-center justify-between p-4 border rounded-lg">
                            <div className="flex items-center space-x-4">
                              <Key className="h-5 w-5 text-slate-400" />
                              <div>
                                <h4 className="font-medium">{apiKey.name}</h4>
                                <p className="text-sm text-slate-500 font-mono">{apiKey.key}</p>
                                <p className="text-xs text-slate-400">
                                  Created: {apiKey.createdAt} • Last used: {apiKey.lastUsed}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center space-x-2">
                              <Badge variant={apiKey.status === "active" ? "default" : "secondary"}>
                                {apiKey.status}
                              </Badge>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleCopyApiKey(apiKey.key)}
                              >
                                <Copy className="h-4 w-4" />
                              </Button>
                              {apiKey.status === "active" && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleRevokeApiKey(apiKey.id)}
                                >
                                  Revoke
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* User Info Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Account Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center">
                      <User className="h-5 w-5 text-blue-600 dark:text-blue-300" />
                    </div>
                    <div>
                      <p className="font-medium">{userProfile.name}</p>
                      <p className="text-sm text-slate-500">{userProfile.email}</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t">
                    <div className="flex justify-between text-sm">
                      <span>Organization</span>
                      <span className="font-medium">{userProfile.organization}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>Role</span>
                      <Badge variant="outline">{userProfile.role}</Badge>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>Member Since</span>
                      <span className="font-medium">{new Date(userProfile.joinedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Security Status */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  Security Status
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Two-Factor Auth</span>
                    {securitySettings.twoFactorEnabled ? (
                      <CheckCircle className="h-4 w-4 text-green-600" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm">Active API Keys</span>
                    <Badge variant="outline">
                      {apiKeys.filter(k => k.status === "active").length}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm">IP Whitelist</span>
                    <Badge variant="outline">
                      {securitySettings.ipWhitelist.length} IPs
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Quick Actions */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Quick Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button variant="outline" className="w-full justify-start">
                  <Database className="h-4 w-4 mr-2" />
                  Export Data
                </Button>
                <Button variant="outline" className="w-full justify-start">
                  <Globe className="h-4 w-4 mr-2" />
                  Documentation
                </Button>
                <Button variant="outline" className="w-full justify-start text-red-600 hover:text-red-700">
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Account
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}