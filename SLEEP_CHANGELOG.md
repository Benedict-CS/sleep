# SLEEP 睡眠作息日誌系統 - 開發與架構記錄 (Changelog)

> 本文件記錄 `sleep` 專案的架構決策、資料規則、雲端與 Egress 優化、以及效能實測結果，供後續維護與 AI Agent 快速接手參考。

---

## 一、專案總覽與部署資訊

* **前端框架**：Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + 原生 SVG 圖表（零 Recharts 依賴）
* **雲端資料庫**：與 **Workout** 共用同一個 Supabase Project（`sbvcbkvnvhwalypmzbvt`，Region：`ap-south-1`），於 `public.sleep_logs` 獨立資料表運行，並啟用 RLS 僅允許伺服器端 `SUPABASE_SECRET_KEY` 存取。
* **部署平台**：Vercel (`spinnedict/sleep`，`https://sleep-omega-two.vercel.app`)，Function Region 設為新加坡 `sin1`（`vercel.json`）。
* **GitHub Repo**：`https://github.com/Benedict-CS/sleep`（Public）
* **PWA**：支援 `manifest.json`、iOS Safe Area 適配、Service Worker (`public/sw.js`，目前版本 `sleep-pwa-v7`)。

---

## 二、核心資料規則與歷史匯入規格 (2024–2026)

1. **日期歸屬原則（Wake-up Date）**
   * 所有紀錄統一以**「起床當天日期」**為 `wake_date`（例：`03/24 12:00a.m. 08:00a.m.`、`04/05 00:45a.m. 08:45a.m.`、`11/30 00:40a.m. 08:15a.m.` 皆歸於該日）。
   * 若入睡時間大於起床時間（如 `23:30 → 07:00`），自動視為跨午夜計算時長（`+1440` 分鐘）。
2. **歷史純文字解析容錯（`src/lib/sleep-parser.ts`）**
   * 同時將 `12:xx a.m.` 與 `00:xx a.m.` 正規化為凌晨 `00:xx`。
   * 支援全形冒號 `：`、多餘空格、缺點 `.m.`（2024/11–12 月格式）、`23:55a.m.` 等習慣性打法。
   * 支援當手寫時長與 `23:xx → 起床` 完全吻合時，自動將誤寫的 `11:xx a.m.` 修正為 `23:xx`（例：`2025/06/29`、`2025/07/04`、`2024/01/02–03`）。
   * 行尾標記 ` X` 的作廢紀錄（`2025/08/22`）自動略過；連續重複貼上同內容自動去重（`2024/02/26–28`）。
   * 偵測手算時長誤差（如 `2026/01/23`、`2026/09/28`），在匯入預覽提示並以實際時間差為準。
3. **三種紀錄狀態與年度天數對齊**
   * `normal`（實測夜眠）：計入平均入睡、平均起床、平均時長與 ≥7 小時達標率。
   * `special`（特殊日，如 `飛機上`、`睡機場`、`不知道去哪裡了`）：計入年度總天數，不計入夜眠平均。
   * `estimated`（平均補記）：以該日前後 `±7 天` 實測平均（對齊 5 分鐘刻度）補齊漏記日，計入年度總天數但不污染實測平均，UI 以虛線框與「平均補記」標籤區分；目前雲端共 `1,067` 筆，完美對齊日曆：
     * **2024**：`366` 天（`365` 實測 + `1` 特殊）
     * **2025**：`365` 天（`359` 實測 + `4` 特殊 + `2` 補記：`08/29`、`08/30`）
     * **2026（截至 12/02）**：`336` 天（`331` 實測 + `1` 特殊 + `4` 補記：`02/02`、`06/04`、`06/14`、`09/09`）
4. **預設目標與操作習慣**
   * 新增睡眠（「記一筆睡眠」）預設入睡 `01:15`、預設起床 `08:15`（上班日目標 `7 小時 00 分`），並提供「帶入現在」及「±7 天平均補記」快捷鈕。
   * 分析頁（`/analytics`）預設顯示當年（`2026`），可手動切換 `2025`、`2024` 或 `全部年份`。

---

## 三、效能與 Supabase Egress 優化記錄

1. **問題診斷（優化前實測）**
   * `GET /api/auth/me`：`364 ms`
   * `GET /api/sleep`（1,067 筆）：`2,784 ms`
   * 原因並非資料量過大（1,067 筆僅約 150 KB），而是 Vercel Function 預設在美東 `iad1`，往返孟買 `ap-south-1` Supabase 單次查詢約 650 ms，且原先依序執行 4 次查詢（`count(*)` + `500` 筆 × 3 頁）。
2. **已實作的優化方案**
   * **Vercel 區域改為新加坡 `sin1`**（`vercel.json`），大幅縮短台灣 ↔ Vercel ↔ 孟買往返延遲。
   * **精簡查詢與去除冗餘回合**（`src/app/api/sleep/route.ts`）：移除 `raw_text` 欄位、`PAGE_SIZE` 提高至 `1000`、僅在全量第 1 頁為空時才檢查自動匯入。
   * **Delta 增量同步（`?since=`）+ 唯讀快取秒開**（`src/lib/sleep-client.ts`、`src/components/AuthGuard.tsx`、`src/components/CloudRefreshManager.tsx`）：
     * 寫入一律直接寫雲端（單一來源，不做離線雙軌衝突）。
     * 讀取端於記憶體與 `localStorage` 保留唯讀 Delta 快取（`sleep_cloud_delta_cache_v2`），切換分頁或重開 PWA 時以 `0 ms` 即時渲染，背景僅帶 `?since=最後更新時間` 拉取變動列（平常 0 筆異動僅幾十 bytes）。
   * **動態載入種子資料**：`sleep-seed.ts` 改為僅在 `503` 預覽模式或 `/import` 點擊載入時才動態 `import()`。
3. **優化後實測結果**
   * `GET /api/auth/me`：`364 ms` → **`78 ms`**
   * `GET /api/sleep`（首次全量 1,067 筆）：`2,784 ms` → **`784 ms`**
   * `GET /api/sleep?since=...`（日常增量檢查）：**`179 ms`**
   * 已登入重開 / 分頁切換渲染：**`0 ms` 即時顯示**
