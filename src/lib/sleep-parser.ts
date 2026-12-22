import { normalizeSleepLogInput } from "./sleep-log-validate";
import type { ParsedSleepLine, SleepLog, SleepParseResult } from "./types";

/**
 * Normalize full-width characters and whitespace in raw sleep log lines.
 */
export function normalizeRawLine(line: string): string {
  return line
    .replace(/\uFF1A/g, ":") // 全形冒號 ： -> :
    .replace(/\u3000/g, " ") // 全形空白
    .replace(/[。，]+$/g, "") // 行尾句號逗號
    .trim();
}

/**
 * Parse flexible time tokens like:
 * - "03:40a.m." / "01:15 a.m" / "12:00a.m." / "00:45a.m." / "09:15.m."
 * - "11:30p.m." / "12:30 pm" / "23:30" / "23:55a.m."
 * Returns 24-hour "HH:MM" or null if invalid.
 */
export function parseFlexibleTime(token: string): string | null {
  const cleaned = normalizeRawLine(token).toLowerCase().replace(/\s+/g, "");
  const m = cleaned.match(/^(\d{1,2}):(\d{2})(a\.?m\.?|p\.?m\.?|\.m\.?)?$/i);
  if (!m) return null;

  let hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  const meridiem = m[3]?.toLowerCase() || "";

  if (minute < 0 || minute > 59) return null;

  if (meridiem.startsWith("a") || meridiem.startsWith(".m")) {
    // 支援 12:xx a.m. 與 00:xx a.m. 都視為凌晨 00:xx；
    // 23:55a.m. 等 13~23 點誤加 a.m. 的情況保留 24 小時制
    if (hour === 12 || hour === 0) {
      hour = 0;
    } else if (hour >= 13 && hour <= 23) {
      // keep 24h hour as-is
    } else if (hour < 0 || hour > 11) {
      return null;
    }
  } else if (meridiem.startsWith("p")) {
    if (hour === 12) {
      hour = 12;
    } else if (hour >= 1 && hour <= 11) {
      hour += 12;
    } else if (hour >= 13 && hour <= 23) {
      // keep 24h hour as-is
    } else {
      return null;
    }
  } else {
    if (hour < 0 || hour > 23) return null;
  }

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
}

/**
 * Calculate sleep duration in minutes from 24h HH:MM strings.
 * Handles crossing midnight automatically (e.g., 23:30 -> 07:00 = 450 mins).
 */
export function calcDurationMinutes(sleepAt: string, wakeAt: string): number {
  const s = timeToMinutes(sleepAt);
  const w = timeToMinutes(wakeAt);
  const diff = w - s;
  return diff < 0 ? diff + 1440 : diff;
}

/**
 * Parse duration strings like "7hrs00mins", "7 hrs 5 mins", "7hr5min", "7h05m".
 */
export function parseDurationToken(token: string): number | null {
  const m = token.trim().match(/^(\d{1,2})\s*h(?:rs?)?\s*(\d{1,2})\s*m(?:ins?)?$/i);
  if (!m) return null;
  const hrs = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  if (mins < 0 || mins > 59) return null;
  return hrs * 60 + mins;
}

export function formatDurationLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs}hrs${String(mins).padStart(2, "0")}mins`;
}

export function formatDurationShort(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs}h${String(mins).padStart(2, "0")}m`;
}

export function formatDurationChinese(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs} 小時 ${String(mins).padStart(2, "0")} 分`;
}

/**
 * Format 24h "HH:MM" into user's classic format like "03:40a.m." or "11:30p.m.".
 * Keeps midnight hour as "00:xxa.m." matching user's 2026 style.
 */
export function formatTimeAMPM(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  const m = String(parseInt(mStr, 10)).padStart(2, "0");
  if (h < 12) {
    return `${String(h).padStart(2, "0")}:${m}a.m.`;
  }
  const pmH = h === 12 ? 12 : h - 12;
  return `${String(pmH).padStart(2, "0")}:${m}p.m.`;
}

export function formatSleepLine(log: SleepLog): string {
  const sleepDate = getSleepDateForLine(log);
  const mmdd = sleepDate.slice(5).replace("-", "/");
  // 一筆紀錄只能佔一行，備註內的換行改為空白，否則再匯入時後半段會遺失
  const note = (log.note || "").replace(/\s+/g, " ").trim();
  if (log.status === "special") {
    return `${mmdd} ${note || "特殊紀錄"}`.trim();
  }
  if (log.status === "in_progress" || !log.sleep_at || !log.wake_at) {
    return `${mmdd} ${log.sleep_at ? formatTimeAMPM(log.sleep_at) : "--:--"} (睡眠中)${note ? ` ${note}` : ""}`;
  }
  const dur =
    typeof log.duration_min === "number"
      ? log.duration_min
      : calcDurationMinutes(log.sleep_at, log.wake_at);
  // 補記一定帶「平均補記」字樣，再匯入時才不會被當成實測而混入平均
  const baseNote =
    log.status === "estimated" && !/平均補記/.test(note)
      ? `平均補記 ${note}`.trim()
      : note;
  const hasNapTag = /(?:^|\s)\[午睡\](?=\s|$)/.test(baseNote);
  const noteParts: string[] = [];
  if (log.is_nap && !hasNapTag) noteParts.push("[午睡]");
  if (baseNote) noteParts.push(baseNote);
  const noteSuffix = noteParts.length > 0 ? ` ${noteParts.join(" ")}` : "";
  return `${mmdd} ${formatTimeAMPM(log.sleep_at)} ${formatTimeAMPM(log.wake_at)} ${formatDurationLabel(dur)}${noteSuffix}`;
}

function getSleepDateForLine(log: SleepLog): string {
  if (
    log.status === "special" ||
    log.status === "in_progress" ||
    !log.sleep_at ||
    !log.wake_at ||
    timeToMinutes(log.sleep_at) <= timeToMinutes(log.wake_at)
  ) {
    return log.wake_date;
  }
  const [year, month, day] = log.wake_date.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day - 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function exportLogsToClassicText(logs: SleepLog[]): string {
  const active = logs
    .filter((l) => !l.deleted_at && l.status !== "in_progress")
    .sort(
      (a, b) =>
        getSleepDateForLine(a).localeCompare(getSleepDateForLine(b)) ||
        a.id.localeCompare(b.id)
    );

  const lines: string[] = [];
  let lastYear: number | null = null;
  let lastMonth: string | null = null;

  for (const log of active) {
    const sleepDate = getSleepDateForLine(log);
    const year = parseInt(sleepDate.slice(0, 4), 10);
    if (year !== lastYear) {
      if (lines.length > 0) lines.push("");
      lines.push(`## ${year} 睡覺`);
      lines.push(String(year));
      lastMonth = null;
      lastYear = year;
    }
    const month = sleepDate.slice(5, 7);
    if (lastMonth !== null && month !== lastMonth) {
      lines.push("");
    }
    lastMonth = month;
    lines.push(formatSleepLine(log));
  }

  return lines.join("\n");
}

/**
 * 還原「下載 JSON 備份」的內容：保留原本 id，供匯入比對是否已存在。
 * 不是 JSON 陣列時回傳 null，改走純文字解析。
 */
function parseSleepBackupJson(
  rawInput: string,
  defaultYear: number
): SleepParseResult | null {
  const text = rawInput.trim();
  if (!text.startsWith("[")) return null;
  let rows: unknown;
  try {
    rows = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(rows)) return null;

  const result: SleepParseResult = {
    year: defaultYear,
    logs: [],
    parsedLines: [],
    mismatches: [],
    specials: [],
    comments: [],
    unparsed: [],
  };
  rows.forEach((row, index) => {
    const lineNumber = index + 1;
    const normalized = normalizeSleepLogInput(row);
    if (!normalized.ok) {
      const bad: ParsedSleepLine = {
        lineNumber,
        raw: `第 ${lineNumber} 筆備份：${normalized.error}`,
        kind: "comment",
      };
      result.parsedLines.push(bad);
      result.unparsed.push(bad);
      return;
    }
    const { log } = normalized;
    // 進行中的打卡與已刪除的紀錄不還原
    if (log.status === "in_progress" || (row as SleepLog).deleted_at) return;
    const item: ParsedSleepLine = {
      lineNumber,
      raw: formatSleepLine(log),
      kind: log.status === "special" ? "special" : "sleep",
      wake_date: log.wake_date,
      sleep_at: log.sleep_at,
      wake_at: log.wake_at,
      duration_min: log.duration_min,
      note: log.note,
      log,
    };
    result.logs.push(log);
    result.parsedLines.push(item);
    if (log.status === "special") result.specials.push(item);
  });
  return result;
}

/**
 * Parse raw multi-line sleep text (2022–2026 style) into structured SleepLog entries.
 */
export function parseSleepText(
  rawInput: string,
  defaultYear = new Date().getFullYear()
): SleepParseResult {
  const backup = parseSleepBackupJson(rawInput, defaultYear);
  if (backup) return backup;

  const rawLines = rawInput.split(/\r?\n/);
  let currentYear = defaultYear;
  let prevMonth: number | null = null;
  const mainDateCounts = new Map<string, number>();
  const napDateCounts = new Map<string, number>();
  const seenSignatures = new Set<string>();

  const logs: SleepLog[] = [];
  const parsedLines: ParsedSleepLine[] = [];
  const mismatches: ParsedSleepLine[] = [];
  const specials: ParsedSleepLine[] = [];
  const comments: ParsedSleepLine[] = [];
  const unparsed: ParsedSleepLine[] = [];

  const nowIso = new Date().toISOString();

  for (let i = 0; i < rawLines.length; i++) {
    const lineNumber = i + 1;
    const raw = rawLines[i];
    const clean = normalizeRawLine(raw);

    if (!clean) {
      parsedLines.push({ lineNumber, raw, kind: "blank" });
      continue;
    }

    // Year header like "## 2026 睡覺" or "2026"
    const yearHeaderMatch = clean.match(/^(?:##\s*)?(20\d{2})(?:\s+睡覺)?$/);
    if (yearHeaderMatch) {
      currentYear = parseInt(yearHeaderMatch[1], 10);
      prevMonth = null;
      parsedLines.push({ lineNumber, raw, kind: "year_header" });
      continue;
    }

    // Date prefix: "MM/DD ..." or "YYYY/MM/DD ..." or "YYYY-MM-DD ..."
    const datePrefixMatch = clean.match(
      /^(?:(20\d{2})[/-])?(\d{1,2})[/-](\d{1,2})\s+(.+)$/
    );
    if (!datePrefixMatch) {
      const commentLine: ParsedSleepLine = {
        lineNumber,
        raw,
        kind: "comment",
        note: clean,
      };
      parsedLines.push(commentLine);
      comments.push(commentLine);
      continue;
    }

    const explicitYear = datePrefixMatch[1]
      ? parseInt(datePrefixMatch[1], 10)
      : null;
    const month = parseInt(datePrefixMatch[2], 10);
    const day = parseInt(datePrefixMatch[3], 10);
    const rest = datePrefixMatch[4].trim();

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      const bad: ParsedSleepLine = { lineNumber, raw, kind: "comment", note: clean };
      parsedLines.push(bad);
      unparsed.push(bad);
      continue;
    }

    const candidateYear =
      explicitYear !== null
        ? explicitYear
        : prevMonth !== null && prevMonth >= 11 && month <= 2
        ? currentYear + 1
        : currentYear;
    const checkDate = new Date(candidateYear, month - 1, day);
    if (
      checkDate.getFullYear() !== candidateYear ||
      checkDate.getMonth() !== month - 1 ||
      checkDate.getDate() !== day
    ) {
      const bad: ParsedSleepLine = { lineNumber, raw, kind: "comment", note: clean };
      parsedLines.push(bad);
      unparsed.push(bad);
      continue;
    }

    currentYear = candidateYear;
    const rowYear = candidateYear;
    prevMonth = month;

    const entryDate = `${rowYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    // 若整行結尾是獨立的 "X"（例如 "8/22 12:15a.m. 08:15a.m. 8hrs00mins X"），視為作廢紀錄略過
    if (/\s+X$/i.test(rest)) {
      const skippedLine: ParsedSleepLine = {
        lineNumber,
        raw,
        kind: "comment",
        wake_date: entryDate,
        note: `已標記作廢 (${clean})`,
      };
      parsedLines.push(skippedLine);
      comments.push(skippedLine);
      continue;
    }

    // Match two time tokens (separated by whitespace or arrow/dash/tilde), optional duration token, optional trailing note
    const sleepMatch = rest.match(
      /^(\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?|\.m\.?)?)(?:\s*(?:->|→|~|～|-)\s*|\s+)(\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?|\.m\.?)?)(?:\s+(\d{1,2}\s*h(?:rs?)?\s*\d{1,2}\s*m(?:ins?)?))?(?:\s+(.+))?$/i
    );

    if (sleepMatch) {
      let sleepAt = parseFlexibleTime(sleepMatch[1]);
      const wakeAt = parseFlexibleTime(sleepMatch[2]);
      const reportedDur = sleepMatch[3] ? parseDurationToken(sleepMatch[3]) : null;
      const rawNote = sleepMatch[4]?.trim() || null;
      const isNap = Boolean(rawNote && /(?:^|\s)\[午睡\](?=\s|$)/.test(rawNote));
      const note = rawNote
        ? rawNote.replace(/\s*\[午睡\]\s*/g, " ").trim() || null
        : null;

      if (sleepAt && wakeAt) {
        let calcDur = calcDurationMinutes(sleepAt, wakeAt);

        // 自動修正 11:xxa.m. 筆誤為 23:xx (當手寫時長與 23:xx -> wakeAt 完全吻合時，如 11:30a.m. -> 08:30a.m. 9hrs00mins)
        if (
          reportedDur !== null &&
          calcDur !== reportedDur &&
          sleepAt.startsWith("11:")
        ) {
          const candidatePm = `23:${sleepAt.slice(3)}`;
          if (calcDurationMinutes(candidatePm, wakeAt) === reportedDur) {
            sleepAt = candidatePm;
            calcDur = reportedDur;
          }
        }

        const [dateYear, dateMonth, dateDay] = entryDate.split("-").map(Number);
        const wakeDate =
          timeToMinutes(sleepAt) > timeToMinutes(wakeAt)
            ? (() => {
                const next = new Date(
                  Date.UTC(dateYear, dateMonth - 1, dateDay + 1)
                );
                return `${next.getUTCFullYear()}-${String(
                  next.getUTCMonth() + 1
                ).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
              })()
            : entryDate;
        const monthKey = wakeDate.slice(0, 7);
        const wakeYear = parseInt(wakeDate.slice(0, 4), 10);

        // 若同一天出現完全重複的一筆（如複製貼上重複兩次 02/26~02/28），自動去重
        const sig = `${wakeDate}|${sleepAt}|${wakeAt}|${isNap ? "nap" : "main"}|${note || ""}`;
        if (seenSignatures.has(sig)) {
          parsedLines.push({
            lineNumber,
            raw,
            kind: "comment",
            wake_date: wakeDate,
            note: `重複紀錄已略過 (${clean})`,
          });
          continue;
        }
        seenSignatures.add(sig);

        const id = isNap
          ? (() => {
              const napSeq = (napDateCounts.get(wakeDate) || 0) + 1;
              napDateCounts.set(wakeDate, napSeq);
              return `sleep_${wakeDate}_nap_${napSeq}`;
            })()
          : (() => {
              const mainSeq = (mainDateCounts.get(wakeDate) || 0) + 1;
              mainDateCounts.set(wakeDate, mainSeq);
              return mainSeq === 1
                ? `sleep_${wakeDate}`
                : `sleep_${wakeDate}_${mainSeq}`;
            })();

        const durationMismatch =
          reportedDur !== null && reportedDur !== calcDur;
        const isEstimated = Boolean(note && /平均補記/.test(note));

        const log: SleepLog = {
          id,
          wake_date: wakeDate,
          month_key: monthKey,
          year: wakeYear,
          sleep_at: sleepAt,
          wake_at: wakeAt,
          duration_min: calcDur,
          reported_duration_min: reportedDur,
          status: isEstimated ? "estimated" : "normal",
          is_nap: isNap,
          note,
          raw_text: clean,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
        };

        const item: ParsedSleepLine = {
          lineNumber,
          raw,
          kind: "sleep",
          wake_date: wakeDate,
          sleep_at: sleepAt,
          wake_at: wakeAt,
          duration_min: calcDur,
          reported_duration_min: reportedDur,
          durationMismatch,
          note,
          log,
        };

        logs.push(log);
        parsedLines.push(item);
        if (durationMismatch) mismatches.push(item);
        continue;
      }
    }

    // 開頭是兩個時間卻解析不出來（如 25:10、08:75）屬於打錯，不當成特殊日存入
    if (/^\d{1,2}:\d{2}\S*\s*(?:->|→|~|～|-)?\s*\d{1,2}:\d{2}/.test(rest)) {
      const bad: ParsedSleepLine = { lineNumber, raw, kind: "comment", note: clean };
      parsedLines.push(bad);
      unparsed.push(bad);
      continue;
    }

    const mainSeq = (mainDateCounts.get(entryDate) || 0) + 1;
    mainDateCounts.set(entryDate, mainSeq);
    const id =
      mainSeq === 1
        ? `sleep_${entryDate}`
        : `sleep_${entryDate}_${mainSeq}`;

    // Otherwise treat as special day entry (e.g. "04/04 飛機上")
    const specialLog: SleepLog = {
      id,
      wake_date: entryDate,
      month_key: entryDate.slice(0, 7),
      year: rowYear,
      sleep_at: null,
      wake_at: null,
      duration_min: null,
      reported_duration_min: null,
      status: "special",
      is_nap: false,
      note: rest,
      raw_text: clean,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };

    const specialLine: ParsedSleepLine = {
      lineNumber,
      raw,
      kind: "special",
      wake_date: entryDate,
      note: rest,
      log: specialLog,
    };

    logs.push(specialLog);
    parsedLines.push(specialLine);
    specials.push(specialLine);
  }

  return {
    year: currentYear,
    logs,
    parsedLines,
    mismatches,
    specials,
    comments,
    unparsed,
  };
}

/**
 * 匯入比對用簽章：起床日 + 入睡 + 起床 + 是否午睡。
 * App 內產生的 id（如 sleep_live_*、sleep_*_nap_<timestamp>）與文字解析出的 id 不同，
 * 因此改用內容比對避免「匯出 → 再匯入」產生重複紀錄。
 */
export function getSleepImportSignature(
  log: Pick<SleepLog, "wake_date" | "sleep_at" | "wake_at" | "is_nap">
): string {
  return `${log.wake_date}|${log.sleep_at || ""}|${log.wake_at || ""}|${
    log.is_nap ? "nap" : "main"
  }`;
}

/**
 * 預設「只新增」：已存在相同 id 或相同內容簽章的紀錄一律略過，不覆蓋 App 內編輯過的資料。
 */
export function planSleepImport(
  incoming: SleepLog[],
  existing: SleepLog[]
): { toInsert: SleepLog[]; skipped: SleepLog[] } {
  const activeExisting = existing.filter((l) => !l.deleted_at);
  const existingIds = new Set(activeExisting.map((l) => l.id));
  const existingSigs = new Set(activeExisting.map(getSleepImportSignature));
  const toInsert: SleepLog[] = [];
  const skipped: SleepLog[] = [];
  for (const log of incoming) {
    const sig = getSleepImportSignature(log);
    if (existingIds.has(log.id) || existingSigs.has(sig)) {
      skipped.push(log);
      continue;
    }
    existingIds.add(log.id);
    existingSigs.add(sig);
    toInsert.push(log);
  }
  return { toInsert, skipped };
}
