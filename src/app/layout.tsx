import type { Metadata, Viewport } from "next";
import "./globals.css";
import Link from "next/link";
import { Moon } from "lucide-react";
import { AuthGuard, PreviewBanner } from "@/components/AuthGuard";
import { BottomNav } from "@/components/BottomNav";
import { CloudRefreshManager } from "@/components/CloudRefreshManager";

export const metadata: Metadata = {
  title: "Sleep - 睡眠作息日誌",
  description: "極簡每日睡眠記錄、作息趨勢分析與多年純文字無痛匯入 PWA",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Sleep",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080b14",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-TW">
      <head>
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
      </head>
      <body className="antialiased bg-[#080b14] text-slate-100 min-h-[100dvh]">
        <AuthGuard>
          <header className="sticky top-0 z-40 bg-[#080b14]/90 backdrop-blur-md border-b border-[#232e48]/70 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 pb-3">
            <div className="max-w-3xl mx-auto w-full flex items-center justify-between">
              <Link
                href="/"
                className="flex items-center gap-2 font-black tracking-wider text-lg text-indigo-300 active:scale-95 transition-transform min-h-[32px]"
              >
                <Moon className="w-5 h-5 text-indigo-400" />
                <span>SLEEP</span>
              </Link>
              <span className="text-[11px] text-slate-400 font-medium">
                每日作息追蹤
              </span>
            </div>
          </header>

          <main className="max-w-3xl mx-auto pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
            <PreviewBanner />
            {children}
          </main>

          <CloudRefreshManager />
          <BottomNav />
        </AuthGuard>

        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').catch(function(err) {
                    console.warn('SW registration failed:', err);
                  });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
