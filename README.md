# Sleep - 睡眠作息日誌 (PWA)

極簡、低藍光夜間護眼風格的個人睡眠與作息追蹤 PWA，與 **Workout** 共用同一個 Supabase Project（獨立資料表 `sleep_logs`），前端完全獨立部署於 Vercel。

## 功能特色
- **一鍵睡眠打卡 / 快速補記**：支援「準備睡覺 → 起床了」即時紀錄，以及 5 分鐘刻度手動補記與單行貼上解析。
- **跨夜 & 特殊日支援**：統一以「起床日」歸屬日期，自動處理 `12:xx a.m.`、`00:xx a.m.`、`11:xx p.m.` 跨午夜時長計算，並支援 `飛機上` 等特殊日標記與備註。
- **2022–2026 純文字無痛匯入 & 匯出**：寬容解析全形冒號、空白與缺點格式，自動稽核手算時長誤差，並可一鍵匯出回經典純文字格式。
- **原生 React 19 SVG 圖表**：入睡–起床作息帶狀圖、睡眠時長趨勢線、月度/年度對比總表。
- **完整 iOS / Android PWA**：支援 `manifest.json`、`sw.js` 快取與安全區適配。

## 雲端設定步驟（共用 Workout Supabase）
1. 前往 **Workout 的 Supabase Dashboard → SQL Editor**，執行 [`supabase/migrations/001_sleep_init.sql`](supabase/migrations/001_sleep_init.sql) 建立 `public.sleep_logs` 資料表。
2. 在本機 `.env.local` 與 **Vercel Project → Settings → Environment Variables** 填入：
   - `SUPABASE_URL`（同 Workout）
   - `SUPABASE_SECRET_KEY`（同 Workout）
   - 可選：`SLEEP_USERNAME`、`SLEEP_PASSWORD`、`AUTH_SESSION_SECRET`
3. 重新部署 `npm run deploy`。
