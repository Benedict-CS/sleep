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
        className="px-4 py-2 rounded-xl bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
      >
        重新載入
      </button>
    </div>
  );
}
