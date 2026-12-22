"use client";

import { X } from "lucide-react";

export default function ErrorBanner({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs rounded-xl pl-3 pr-1 py-1"
    >
      <span className="min-w-0 py-1.5">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="關閉訊息"
        className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-300 hover:bg-rose-500/15 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
