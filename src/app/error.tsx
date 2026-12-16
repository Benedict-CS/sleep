"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center space-y-3">
      <h2 className="text-base font-bold text-rose-300">頁面載入發生異常</h2>
      <p className="text-xs text-slate-400">{error?.message || "未知錯誤"}</p>
      <button
        onClick={() => reset()}
        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-500 text-white text-sm font-semibold cursor-pointer active:scale-95"
      >
        重新載入
      </button>
    </div>
  );
}
