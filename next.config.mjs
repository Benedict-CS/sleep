import { writeFileSync } from "node:fs";

// 每次建置產生一個版本號：寫進前端程式，也寫成 public/version.json，
// App 從背景切回來時比對兩者，不同就提示「有新版本」。
// 建置過程可能多次載入這個檔（含子行程），存進 process.env 讓整次建置共用同一個值
const APP_VERSION = (process.env.SLEEP_APP_VERSION ||=
  process.env.VERCEL_DEPLOYMENT_ID ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  String(Date.now()));

try {
  writeFileSync(
    new URL("./public/version.json", import.meta.url),
    JSON.stringify({ version: APP_VERSION }) + "\n"
  );
} catch {
  // 寫不進去時只是不會提示更新，不影響建置
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: APP_VERSION,
  },
};

export default nextConfig;
