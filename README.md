# Sleep - 睡眠作息日誌 (PWA)

極簡、低藍光夜間護眼風格的個人睡眠與作息追蹤 PWA，與 **Workout** 共用同一個 Supabase Project（獨立資料表 `sleep_logs`），前端完全獨立部署於 Vercel。

## 功能特色
- **一鍵睡眠打卡 / 快速補記**：支援「準備睡覺 → 起床了」即時紀錄，以及 5 分鐘刻度手動補記與單行貼上解析。
- **跨夜 & 特殊日支援**：資料及統計一律歸屬「起床日」；輸入入睡日期與時間後，跨午夜會自動歸到翌日起床日，並同時顯示兩個日期。支援 `12:xx a.m.`、`00:xx a.m.`、`11:xx p.m.` 與特殊日備註。
- **純文字匯入 & 匯出**：寬容解析全形冒號、空白與缺點格式，自動稽核手算時長誤差；打錯的時間（如 `25:10`）會列為無法解析，不會存入。匯入只新增、不覆蓋既有紀錄，並可一鍵匯出回經典純文字格式或下載 JSON 備份。
- **原生 React SVG 圖表**：入睡–起床作息帶狀圖、睡眠時長趨勢線、月度/年度對比總表。
- **iOS / Android PWA**：支援 `manifest.json`、更新後清理舊版快取，並適配安全區。連線開啟過一次後，離線也能開啟首頁、月曆、分析與設定，並查看本機快取的紀錄；新增、編輯、刪除與匯入需要連線。
- **個別帳號資料**：不同登入帳號的雲端睡眠紀錄分開儲存；各帳號偏好設定按使用者分開保存在該裝置。
- **帳號時間精度**：Benedict 的「帶入現在」及一鍵打卡仍四捨五入至 5 分鐘；Amigo 則保留裝置目前的分鐘，不做 5 分鐘取整。
- **作息目標設定**：設定頁預設目標入睡時間為 23:30、起床時間為 07:30；登入成功後直接進入設定頁，匯入／備份與登出也集中在設定。
- **下雪特效**：12 月至 2 月自動飄雪，預設開啟，可在設定頁的「下雪特效」關閉（只影響該裝置）；系統開啟「減少動態效果」時不顯示。聖誕（12/25、12/26）、元旦與春節當天另有小主題。
- **保持登入**：登入後使用安全、HttpOnly 的持續性 Cookie，並在使用時延長有效期（最多每天一次）；手動登出或清除瀏覽資料會結束登入。瀏覽器最長 Cookie 有效期為 400 天，閒置超過此期限需重新登入。
- **舊版 iPhone Safari**：使用 Next.js 14、React 18 及 Tailwind CSS 3，避免 Next.js 16／Tailwind 4 的較新瀏覽器需求，目標支援 iOS 15 Safari。

## 雲端設定步驟（共用 Workout Supabase）
1. 前往 **Workout 的 Supabase Dashboard → SQL Editor**，依序執行 `001_sleep_init.sql`、`002_sleep_user_isolation.sql`、`003_repair_amigo_overnight_sleep.sql`、`004_sleep_account_passwords.sql`。第二個 migration 將舊資料指派給 `Benedict`；若舊帳號名稱不同，先將 migration 中的 `Benedict` 換成舊帳號名稱再執行。第三個 migration 只會修正 Amigo 於 2026-12-12、23:10–06:45 且誤標午睡的那筆資料。第四個 migration 供「變更密碼」使用；未執行時仍可登入，但無法在 App 內改密碼。
2. 在本機 `.env.local` 與 **Vercel Project → Settings → Environment Variables** 填入：
   - `SUPABASE_URL`（同 Workout）
   - `SUPABASE_SECRET_KEY`（同 Workout）
   - `AUTH_SESSION_SECRET`（長且隨機的私密值）
   - 單一登入可用 `SLEEP_USERNAME` / `SLEEP_PASSWORD`；多個登入使用 `SLEEP_ACCOUNTS_JSON` JSON 物件，例如 `{"Benedict":"密碼","Amigo":"另一組密碼"}`。不要把真實密碼提交到 Git。
   - `SLEEP_SEED_OWNER`（預設 `Benedict`；只有這個帳號能在「匯入」頁手動載入舊版內建紀錄）
   - 忘記密碼時：在 App 內改過密碼的帳號，以 Supabase `sleep_account_passwords` 表的值為準（明文，可在 Table Editor 查看或刪除該列，刪除後改用環境變數）；沒改過的帳號，修改 `SLEEP_ACCOUNTS_JSON` 後重新部署。
   - 同一網路位址 10 分鐘內密碼錯 10 次會暫停嘗試，最多等 10 分鐘。
3. 儲存環境變數並部署。首次部署可在 repo 目錄登入並連結 Vercel 專案，再執行部署指令：
   ```sh
   npx vercel login
   npx vercel link
   npm run deploy
   ```
   新帳號登入後會有獨立、空白的紀錄，不會看到其他帳號的日誌。

## 開發
```sh
npm ci
npm run dev          # 沒有 .env.local 時為預覽模式，資料只存在瀏覽器
npm test             # 解析、統計、同步、驗證、登入
npx tsc --noEmit -p .
npm run lint
npm run build
```
- `src/lib/sleep-parser.ts`：純文字解析與匯出；`sleep-stats.ts`：日期歸屬與平均；`sleep-client.ts`：雲端同步與本機快取；`sleep-log-validate.ts`：API 收到的紀錄檢查。
- `src/lib/server/`：登入、密碼、嘗試次數限制與 Supabase 連線，只在伺服器執行。
- 此 Repo 為公開：不要提交密碼、金鑰、`.env.local` 或新的個人紀錄。
- 需支援 iOS 15 Safari：維持 Next.js 14、React 18、Tailwind CSS 3，不使用較新的瀏覽器 API（例如 `AbortSignal.timeout`、`Array.prototype.toSorted`）。

## iPhone 安裝
使用 Safari 開啟網站，點「分享」→「加入主畫面」後從主畫面啟動。若舊版 PWA 停留在載入畫面，先移除主畫面捷徑，再以 Safari 重新開啟網站並重新加入。
