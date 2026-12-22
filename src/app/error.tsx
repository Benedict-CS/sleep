"use client";

import { useEffect } from "react";

export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // 部署新版後，舊頁面可能找不到自己的程式檔；重試沒有用，必須整頁重新載入
  const isChunkError =
    error?.name === "ChunkLoadError" || /loading (css )?chunk/i.test(error?.message || "");

  return (
    <div
      role="alert"
      className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center space-y-3"
    >
      <h2 className="text-base font-bold text-rose-300">頁面載入發生異常</h2>
      <p className="text-xs leading-relaxed text-slate-400">
        {isChunkError
          ? "可能剛更新版本或網路中斷，重新載入即可。"
          : "已儲存的睡眠紀錄不受影響，請重新載入。"}
      </p>
      <button
        type="button"
        onClick={() => (isChunkError ? window.location.reload() : reset())}
        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold cursor-pointer active:scale-95"
      >
        重新載入
      </button>
    </div>
  );
}
