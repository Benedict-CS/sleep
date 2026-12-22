export type SleepStatus = "normal" | "special" | "estimated" | "in_progress";

export interface SleepLog {
  id: string;
  wake_date: string; // YYYY-MM-DD 起床日；status 為 in_progress 時暫存入睡日
  month_key: string; // YYYY-MM
  year: number;
  sleep_at: string | null; // HH:MM (24h)
  wake_at: string | null; // HH:MM (24h)
  duration_min: number | null;
  reported_duration_min?: number | null;
  status: SleepStatus;
  is_nap: boolean;
  note: string | null;
  raw_text?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface ParsedSleepLine {
  lineNumber: number;
  raw: string;
  kind: "sleep" | "special" | "comment" | "year_header" | "blank";
  wake_date?: string;
  sleep_at?: string | null;
  wake_at?: string | null;
  duration_min?: number | null;
  reported_duration_min?: number | null;
  durationMismatch?: boolean;
  note?: string | null;
  log?: SleepLog;
}

export interface SleepParseResult {
  year: number;
  logs: SleepLog[];
  parsedLines: ParsedSleepLine[];
  mismatches: ParsedSleepLine[];
  specials: ParsedSleepLine[];
  comments: ParsedSleepLine[];
  unparsed: ParsedSleepLine[];
}

export interface SleepStatsSummary {
  count: number; // 實測夜眠筆數
  totalDays: number; // 含實測 + 特殊日 + 平均補記之總天數
  specialCount: number;
  estimatedCount: number;
  avgDurationMin: number;
  avgSleepOffsetMin: number; // minutes from 00:00 (negative = before midnight, e.g., -30 = 23:30)
  avgWakeMin: number; // minutes from 00:00
  goalMetCount: number; // >= 420 min (7h)
  goalMetPct: number;
  shortest: SleepLog | null;
  longest: SleepLog | null;
}
