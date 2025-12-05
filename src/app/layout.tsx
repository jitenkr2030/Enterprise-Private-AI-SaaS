import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import Navigation from "@/components/navigation";
import { AuthProvider } from "@/contexts/auth-context";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Multi-Tenant Private-AI API Platform | Enterprise-Grade Zero-Knowledge AI",
  description: "Offer your customers zero-knowledge AI inference with complete privacy. Encrypted payloads → TEE inference → Encrypted results. Enterprise-grade security and compliance.",
  keywords: ["Private AI", "Zero-Knowledge AI", "TEE", "Trusted Execution Environment", "API Platform", "Enterprise AI", "Secure AI", "Multi-Tenant AI", "AI as a Service"],
  authors: [{ name: "Private-AI Platform Team" }],
  icons: {
    icon: "/logo.svg",
  },
  openGraph: {
    title: "Multi-Tenant Private-AI API Platform",
    description: "Enterprise-grade zero-knowledge AI inference platform with complete privacy and security",
    url: "https://privateai.cloud",
    siteName: "Private-AI Platform",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Multi-Tenant Private-AI API Platform",
    description: "Enterprise-grade zero-knowledge AI inference platform with complete privacy and security",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <AuthProvider>
          <Navigation />
          {children}
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  );
}
