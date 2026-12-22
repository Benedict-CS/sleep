/**
 * 密碼嘗試次數限制。只存在單一伺服器執行個體的記憶體，不寫資料庫；
 * 目的是擋下連續猜密碼，並非跨執行個體的嚴格配額。
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 10;
const MAX_KEYS = 1000;

const failures = new Map<string, { count: number; resetAt: number }>();

/** 登入以「位址＋帳號」計次：同一個 Wi-Fi 上另一個人打錯密碼，不會連帶鎖住自己 */
export function getLoginThrottleKey(req: Request, username: string): string {
  return getThrottleKey(req, `login:${username.trim().toLowerCase().slice(0, 64)}`);
}

export function getThrottleKey(req: Request, scope: string): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const ip =
    forwarded.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  return `${scope}:${ip}`;
}

/** 尚需等待的秒數；0 代表可以嘗試。 */
export function getThrottleWaitSeconds(key: string, now = Date.now()): number {
  const entry = failures.get(key);
  if (!entry) return 0;
  if (entry.resetAt <= now) {
    failures.delete(key);
    return 0;
  }
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.resetAt - now) / 1000) : 0;
}

export function recordFailure(key: string, now = Date.now()): void {
  const entry = failures.get(key);
  if (entry && entry.resetAt > now) {
    entry.count++;
    return;
  }
  if (failures.size >= MAX_KEYS) {
    failures.forEach((value, k) => {
      if (value.resetAt <= now) failures.delete(k);
    });
    // 全部都還在時間窗內時，淘汰最早加入的一筆，記憶體維持有上限
    if (failures.size >= MAX_KEYS) {
      const oldest = failures.keys().next().value;
      if (oldest !== undefined) failures.delete(oldest);
    }
  }
  failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
}

export function clearFailures(key: string): void {
  failures.delete(key);
}

export function throttleMessage(waitSeconds: number): string {
  return `嘗試次數過多，請 ${Math.max(1, Math.ceil(waitSeconds / 60))} 分鐘後再試`;
}
