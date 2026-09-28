import { Announcement } from '../../types/announcement';
import { ANNOUNCEMENT_TYPE_MAP } from '../../lib/quickAnnouncements';
import { formatArabicTime, formatArabicRelativeTime } from '../../lib/timeUtils';
import { History, RotateCcw, Clock, MapPin } from 'lucide-react';

interface Props {
  history: Announcement[];
  isLoading: boolean;
  onReuse: (announcement: Announcement) => void;
}

export function AnnouncementHistory({ history, isLoading, onReuse }: Props) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">سجل الإعلانات السابقة</h3>
            <p className="text-xs text-slate-500">آخر 20 إعلاناً تم نشرها خلال اليوم</p>
          </div>
        </div>

        <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">
          {history.length} إعلان
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-2 py-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-slate-100 animate-pulse rounded-xl" />
          ))}
        </div>
      ) : history.length === 0 ? (
        <div className="py-8 text-center text-slate-400 text-sm">
          لم يتم نشر أي إعلانات سابقة بعد في هذا السجل.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
          {history.map((item) => {
            const meta = ANNOUNCEMENT_TYPE_MAP[item.type] || ANNOUNCEMENT_TYPE_MAP.START;
            return (
              <div
                key={item.id}
                className="py-3 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/80 rounded-xl px-2.5 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`w-2 h-2 rounded-full ${meta.dotColor}`} />
                    <span className="text-xs font-bold text-slate-700">{meta.label}</span>

                    {item.is_active && (
                      <span className="text-[11px] px-2 py-0.2 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                        نشط الآن
                      </span>
                    )}

                    {item.gate_name && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="w-3 h-3 text-blue-500" />
                        <span>{item.gate_name}</span>
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                    {item.message}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="flex items-center gap-1 text-xs text-slate-400">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{formatArabicTime(item.created_at)}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">
                      {formatArabicRelativeTime(item.created_at)}
                    </span>
                  </div>

                  <button
                    onClick={() => onReuse(item)}
                    type="button"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 text-xs font-bold flex items-center gap-1 border border-slate-200 transition-colors cursor-pointer"
                    title="إعادة استخدام نص هذا الإعلان في مسودة النشر"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">إعادة استخدام</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
