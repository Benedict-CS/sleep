import type { Metadata, Viewport } from "next";
import "./globals.css";
import Link from "next/link";
import { AuthGuard, PreviewBanner } from "@/components/AuthGuard";
import { BottomNav } from "@/components/BottomNav";
import { CloudRefreshManager } from "@/components/CloudRefreshManager";
import { SeasonalTheme } from "@/components/SeasonalTheme";
import { HeaderTagline, MoonLogo } from "@/components/MoonLogo";
import { UpdateChecker } from "@/components/UpdateChecker";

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
      <body className="antialiased bg-[#080b14] text-slate-100 min-h-app">
        <AuthGuard>
          <header className="sticky top-0 z-40 bg-[#080b14]/90 backdrop-blur-md border-b border-[#232e48]/70 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
            <div className="max-w-3xl mx-auto w-full pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 flex items-center justify-between">
              <Link
                href="/"
                data-season-trigger
                className="flex items-center gap-2 font-black tracking-wider text-lg text-indigo-300 active:scale-95 transition-transform min-h-[32px]"
              >
                <span className="relative inline-flex">
                  <MoonLogo />
                  <svg
                    className="season-xmas season-hat"
                    viewBox="0 0 24 20"
                    aria-hidden="true"
                  >
                    <path d="M3 16 C6 6 13 1 20 5 L17 9 C14 8 11 11 10 16 Z" fill="#dc2626" />
                    <rect x="1.5" y="14.5" width="11" height="4" rx="2" fill="#f8fafc" />
                    <circle cx="20" cy="5" r="2.6" fill="#f8fafc" />
                  </svg>
                  <svg
                    className="season-lunar season-lantern"
                    viewBox="0 0 12 14"
                    aria-hidden="true"
                  >
                    <rect x="4" y="0" width="4" height="2" fill="#fde68a" />
                    <ellipse cx="6" cy="7" rx="5" ry="5.5" fill="#dc2626" />
                    <rect x="3.5" y="12" width="5" height="2" fill="#fde68a" />
                  </svg>
                  <svg
                    className="season-newyear season-spark"
                    viewBox="0 0 12 12"
                    aria-hidden="true"
                  >
                    <path d="M6 0 L7.2 4.8 L12 6 L7.2 7.2 L6 12 L4.8 7.2 L0 6 L4.8 4.8 Z" fill="#fde68a" />
                  </svg>
                </span>
                <span>SLEEP</span>
              </Link>
              <HeaderTagline />
              <div className="season-xmas-group">
                <button
                  type="button"
                  data-season-gift
                  className="season-gift"
                  aria-label="拆聖誕禮物"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4" y="11" width="16" height="10" rx="1.5" fill="#b4434a" />
                    <rect x="2.5" y="7.5" width="19" height="4.5" rx="1.2" fill="#c9565c" />
                    <rect x="10.5" y="7.5" width="3" height="13.5" fill="#e8c987" />
                    <path d="M12 7.5 C8 7.5 5.5 5.5 7 3.5 C8.6 1.6 11.4 4 12 7.5 C12.6 4 15.4 1.6 17 3.5 C18.5 5.5 16 7.5 12 7.5 Z" fill="none" stroke="#e8c987" strokeWidth="1.6" />
                  </svg>
                </button>
                <button
                  type="button"
                  data-season-info
                  className="season-pill season-pill-xmas"
                >
                  聖誕快樂<span className="season-pill-hint"> · 冷知識</span>
                </button>
              </div>
              <button
                type="button"
                data-season-info
                className="season-newyear season-pill season-pill-newyear"
              >
                新年快樂<span className="season-pill-hint"> · 冷知識</span>
              </button>
              <button
                type="button"
                data-season-info
                className="season-lunar season-pill season-pill-lunar"
              >
                新春快樂<span className="season-pill-hint"> · 冷知識</span>
              </button>
            </div>
            {/* 聖誕燈串：只在聖誕主題時顯示，不擋點擊 */}
            <div className="season-lights" aria-hidden="true">
              {Array.from({ length: 14 }, (_, i) => (
                <span key={i} />
              ))}
            </div>
          </header>

          <main className="max-w-3xl mx-auto pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
            <PreviewBanner />
            {children}
          </main>

          <CloudRefreshManager />
          <BottomNav />
          <SeasonalTheme />
          <UpdateChecker />
        </AuthGuard>

        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(function() {
                    return navigator.serviceWorker.ready;
                  }).then(function(reg) {
                    // 第一次開啟時頁面還不受 Service Worker 控制，請它補存離線頁面
                    if (reg.active) reg.active.postMessage('save-pages');
                  }).catch(function(err) {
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
