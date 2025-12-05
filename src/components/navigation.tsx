"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { 
  Home, 
  BarChart3, 
  BookOpen, 
  Settings, 
  Menu, 
  X,
  Shield,
  Zap,
  LogOut,
  User,
  Key
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";

const navigation = [
  { name: "Home", href: "/", icon: Home, requireAuth: false },
  { name: "Dashboard", href: "/dashboard", icon: BarChart3, requireAuth: true },
  { name: "Documentation", href: "/docs", icon: BookOpen, requireAuth: false },
  { name: "Settings", href: "/settings", icon: Settings, requireAuth: true },
];

export default function Navigation() {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, logout } = useAuth();

  const handleGetApiKey = () => {
    if (isAuthenticated) {
      router.push("/settings?tab=api-keys");
    } else {
      router.push("/auth/register");
    }
  };

  const handleStartBuilding = () => {
    if (isAuthenticated) {
      router.push("/docs");
    } else {
      router.push("/auth/register");
    }
  };

  const handleLogout = () => {
    logout();
    router.push("/");
  };

  const handleProtectedNavigation = (href: string, requireAuth: boolean) => {
    if (requireAuth && !isAuthenticated) {
      router.push("/auth/login");
      return false;
    }
    return true;
  };

  return (
    <nav className="bg-white dark:bg-slate-900 shadow-sm border-b border-slate-200 dark:border-slate-700">
      <div className="container mx-auto px-4">
        <div className="flex justify-between items-center h-16">
          {/* Logo and Brand */}
          <div className="flex items-center space-x-4">
            <Link href="/" className="flex items-center space-x-2">
              <Shield className="h-8 w-8 text-blue-600" />
              <div>
                <span className="font-bold text-xl">Private-AI</span>
                <span className="block text-xs text-slate-500">API Platform</span>
              </div>
            </Link>
          </div>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center space-x-6">
            {navigation.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={(e) => {
                    if (!handleProtectedNavigation(item.href, item.requireAuth)) {
                      e.preventDefault();
                    }
                  }}
                  className={`flex items-center space-x-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300"
                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>

          {/* CTA Button */}
          <div className="hidden md:flex items-center space-x-4">
            {isAuthenticated ? (
              <>
                <Button variant="outline" size="sm" onClick={handleGetApiKey}>
                  <Key className="h-4 w-4 mr-2" />
                  Get API Key
                </Button>
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={handleStartBuilding}>
                  <Zap className="h-4 w-4 mr-2" />
                  Start Building
                </Button>
                <div className="flex items-center space-x-2 ml-4 pl-4 border-l border-slate-200">
                  <div className="flex items-center space-x-2">
                    <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center">
                      <User className="h-4 w-4 text-blue-600 dark:text-blue-300" />
                    </div>
                    <span className="text-sm font-medium">{user?.name}</span>
                  </div>
                  <Button variant="ghost" size="sm" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" />
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => router.push("/auth/login")}>
                  Sign In
                </Button>
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={handleGetApiKey}>
                  <Zap className="h-4 w-4 mr-2" />
                  Start Building
                </Button>
              </>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="md:hidden">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsOpen(!isOpen)}
            >
              {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </Button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {isOpen && (
          <div className="md:hidden">
            <div className="px-2 pt-2 pb-3 space-y-1 border-t border-slate-200 dark:border-slate-700">
              {navigation.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    onClick={(e) => {
                      setIsOpen(false);
                      if (!handleProtectedNavigation(item.href, item.requireAuth)) {
                        e.preventDefault();
                      }
                    }}
                    className={`flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium transition-colors ${
                      isActive
                        ? "bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.name}</span>
                  </Link>
                );
              })}
              
              {isAuthenticated ? (
                <div className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3">
                  <div className="flex items-center space-x-2 px-3 py-2">
                    <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center">
                      <User className="h-4 w-4 text-blue-600 dark:text-blue-300" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{user?.name}</p>
                      <p className="text-xs text-slate-500">{user?.email}</p>
                    </div>
                  </div>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="w-full justify-start mt-2"
                    onClick={() => {
                      setIsOpen(false);
                      handleGetApiKey();
                    }}
                  >
                    Get API Key
                  </Button>
                  <Button 
                    size="sm" 
                    className="w-full justify-start bg-blue-600 hover:bg-blue-700 mt-2"
                    onClick={() => {
                      setIsOpen(false);
                      handleStartBuilding();
                    }}
                  >
                    <Zap className="h-4 w-4 mr-2" />
                    Start Building
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="w-full justify-start mt-2"
                    onClick={() => {
                      setIsOpen(false);
                      handleLogout();
                    }}
                  >
                    <LogOut className="h-4 w-4 mr-2" />
                    Sign Out
                  </Button>
                </div>
              ) : (
                <div className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3 space-y-2">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="w-full justify-start"
                    onClick={() => {
                      setIsOpen(false);
                      router.push("/auth/login");
                    }}
                  >
                    Sign In
                  </Button>
                  <Button 
                    size="sm" 
                    className="w-full justify-start bg-blue-600 hover:bg-blue-700"
                    onClick={() => {
                      setIsOpen(false);
                      handleGetApiKey();
                    }}
                  >
                    <Zap className="h-4 w-4 mr-2" />
                    Start Building
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}