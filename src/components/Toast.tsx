"use client";

import { useCallback, useEffect, useState } from "react";

export interface ToastItem {
  id: number;
  text: string;
}

/** 極簡提示：約 2.5 秒後自動消失，不依賴任何套件。 */
export default function Toast({
  toast,
  onDone,
  durationMs = 2500,
}: {
  toast: ToastItem | null;
  onDone: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDone, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, onDone, durationMs]);

  // 外層常駐，螢幕閱讀器才會朗讀後來出現的文字
  return (
    <div
      role="status"
      className="fixed inset-x-0 z-[60] bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] px-4 flex justify-center pointer-events-none"
    >
      {toast && (
        <div
          onClick={onDone}
          className="pointer-events-auto max-w-md px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-sm text-slate-100 text-center font-semibold shadow-lg"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
  }, []);
  const clearToast = useCallback(() => setToast(null), []);
  return { toast, showToast, clearToast };
}
