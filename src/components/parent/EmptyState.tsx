import { BellRing, ShieldCheck, Sparkles } from 'lucide-react';

interface Props {
  schoolName?: string;
}

export function EmptyState({ schoolName = 'موقع Nidaa' }: Props) {
  return (
    <div
      aria-live="polite"
      className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-md p-8 sm:p-12 text-center flex flex-col items-center justify-center relative overflow-hidden"
    >
      {/* Background soft glow */}
      <div className="absolute inset-0 bg-radial from-emerald-50/40 via-transparent to-transparent pointer-events-none" />

      <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center mb-5 shadow-xs">
        <BellRing className="w-8 h-8 text-slate-400 animate-pulse" />
      </div>

      <h2 className="text-xl sm:text-2xl font-bold text-slate-800 mb-2">
        لا توجد تحديثات حالياً
      </h2>

      <p className="text-sm sm:text-base text-slate-600 max-w-md mx-auto leading-relaxed mb-6 font-medium">
        سيظهر أي تحديث جديد هنا تلقائياً فور نشره من قِبل إدارة المدرسة دون الحاجة لتحديث الصفحة.
      </p>

      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
        <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
        <span>الشاشة متصلة وجاهزة لاستقبال الإعلانات</span>
      </div>

      <div className="mt-8 pt-6 border-t border-slate-100 w-full max-w-sm flex items-center justify-center gap-2 text-xs text-slate-400">
        <ShieldCheck className="w-4 h-4 text-emerald-600" />
        <span>نظام رسمي معتمد - {schoolName}</span>
      </div>
    </div>
  );
}
