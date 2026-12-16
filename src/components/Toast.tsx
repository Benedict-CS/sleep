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

  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onDone}
      className="fixed left-1/2 -translate-x-1/2 z-[60] bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-sm text-slate-100 font-semibold shadow-lg whitespace-nowrap overflow-hidden text-ellipsis"
    >
      {toast.text}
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
