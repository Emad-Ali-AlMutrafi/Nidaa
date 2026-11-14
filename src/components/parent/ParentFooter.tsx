import { Lock, Smartphone, HelpCircle } from 'lucide-react';

interface Props {
  onNavigateStaff: () => void;
  schoolName?: string;
}

export function ParentFooter({ onNavigateStaff, schoolName = 'موقع Nidaa' }: Props) {
  return (
    <footer className="mt-auto py-6 px-4 text-center border-t border-slate-200/60 bg-white/50 text-slate-500 text-xs">
      <div className="max-w-xl mx-auto space-y-3">
        <div className="flex flex-wrap items-center justify-center gap-4 text-slate-600 font-medium">
          <div className="flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
            <span>يعمل مباشرة في المتصفح</span>
          </div>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <div className="flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-blue-600" />
            <span>للاستفسار: إدارة البوابة المدرسية</span>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100">
          <span>جميع الحقوق محفوظة © {schoolName}</span>
          <button
            onClick={onNavigateStaff}
            type="button"
            className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-700 transition-colors font-medium cursor-pointer"
          >
            <Lock className="w-3 h-3" />
            <span>دخول الكادر المدرسي</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
