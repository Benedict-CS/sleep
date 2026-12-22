import Link from "next/link";

export default function NotFound() {
  return (
    <div className="bg-[#101626] border border-[#232e48] rounded-2xl p-6 text-center space-y-3">
      <h1 className="text-base font-bold text-slate-100">找不到這個頁面</h1>
      <p className="text-xs text-slate-400">網址可能有誤，或頁面已移動。</p>
      <Link
        href="/"
        className="inline-flex items-center min-h-[44px] px-5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold active:scale-95"
      >
        回到睡眠日誌
      </Link>
    </div>
  );
}
