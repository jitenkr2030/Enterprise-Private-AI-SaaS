"use client";

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { AuthService, AuthUser, UserData, LoginCredentials } from '@/lib/auth-service';

interface AuthContextType {
  user: AuthUser | null;
  login: (credentials: LoginCredentials) => Promise<boolean>;
  logout: () => void;
  register: (userData: UserData) => Promise<boolean>;
  isLoading: boolean;
  isAuthenticated: boolean;
  createApiKey: (name: string, permissions?: string[]) => Promise<string>;
  getApiKeys: () => Promise<any[]>;
  revokeApiKey: (apiKeyId: string) => Promise<boolean>;
  getUsageStats: () => Promise<any>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Check for existing session on mount
    const loadUser = async () => {
      try {
        const savedUserId = localStorage.getItem('privateai_user_id');
        if (savedUserId) {
          const authUser = await AuthService.getUserById(savedUserId);
          if (authUser) {
            setUser(authUser);
          } else {
            localStorage.removeItem('privateai_user_id');
          }
        }
      } catch (error) {
        console.error('Failed to load user:', error);
        localStorage.removeItem('privateai_user_id');
      } finally {
        setIsLoading(false);
      }
    };

    loadUser();
  }, []);

  const login = async (credentials: LoginCredentials): Promise<boolean> => {
    setIsLoading(true);
    try {
      const authUser = await AuthService.login(credentials);
      if (authUser) {
        setUser(authUser);
        localStorage.setItem('privateai_user_id', authUser.id);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Login failed:', error);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (userData: UserData): Promise<boolean> => {
    setIsLoading(true);
    try {
      const authUser = await AuthService.register(userData);
      if (authUser) {
        setUser(authUser);
        localStorage.setItem('privateai_user_id', authUser.id);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Registration failed:', error);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('privateai_user_id');
  };

  const createApiKey = async (name: string, permissions: string[] = []): Promise<string> => {
    if (!user) {
      throw new Error('User not authenticated');
    }
    return AuthService.createApiKey(user.id, name, permissions);
  };

  const getApiKeys = async (): Promise<any[]> => {
    if (!user) {
      return [];
    }
    return AuthService.getUserApiKeys(user.id);
  };

  const revokeApiKey = async (apiKeyId: string): Promise<boolean> => {
    if (!user) {
      return false;
    }
    return AuthService.revokeApiKey(apiKeyId, user.id);
  };

  const getUsageStats = async (): Promise<any> => {
    if (!user) {
      return { totalUsage: 0, monthlyUsage: 0, dailyUsage: 0 };
    }
    return AuthService.getUsageStats(user.id, user.tenantId || undefined);
  };

  const value: AuthContextType = {
    user,
    login,
    logout,
    register,
    isLoading,
    isAuthenticated: !!user,
    createApiKey,
    getApiKeys,
    revokeApiKey,
    getUsageStats,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}