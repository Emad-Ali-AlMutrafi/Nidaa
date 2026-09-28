import { useState, useEffect } from 'react';
import { Announcement } from '../../types/announcement';
import { ANNOUNCEMENT_TYPE_MAP } from '../../lib/quickAnnouncements';
import { formatArabicTime, formatArabicRelativeTime } from '../../lib/timeUtils';
import { Radio, StopCircle, Clock, MapPin, AlertCircle, CheckCircle } from 'lucide-react';

interface Props {
  announcement: Announcement | null;
  onEndAnnouncement: () => Promise<void>;
  isEnding: boolean;
}

export function CurrentAnnouncementCard({
  announcement,
  onEndAnnouncement,
  isEnding,
}: Props) {
  const [showConfirmEnd, setShowConfirmEnd] = useState(false);
  const [relativeTime, setRelativeTime] = useState(() =>
    announcement ? formatArabicRelativeTime(announcement.created_at) : ''
  );

  useEffect(() => {
    if (!announcement) return;
    setRelativeTime(formatArabicRelativeTime(announcement.created_at));
    const interval = setInterval(() => {
      setRelativeTime(formatArabicRelativeTime(announcement.created_at));
    }, 5000);
    return () => clearInterval(interval);
  }, [announcement]);

  if (!announcement || !announcement.is_active) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-slate-400" />
            <h2 className="text-base font-bold text-slate-900">الإعلان الحالي المباشر</h2>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-medium">
            لا يوجد إعلان معروض
          </span>
        </div>

        <div className="bg-slate-50 border border-dashed border-slate-200 rounded-xl p-5 text-center">
          <p className="text-sm text-slate-600 font-medium">
            شاشة أولياء الأمور تعرض حالياً: <span className="text-slate-900 font-bold">"لا توجد تحديثات حالياً"</span>
          </p>
          <p className="text-xs text-slate-400 mt-1">
            اختر أحد الإعلانات السريعة أدناه أو اكتب رسالة مخصصة للبدء في النشر.
          </p>
        </div>
      </div>
    );
  }

  const meta = ANNOUNCEMENT_TYPE_MAP[announcement.type] || ANNOUNCEMENT_TYPE_MAP.START;

  return (
    <div className="bg-white rounded-2xl border-2 border-emerald-500 shadow-md shadow-emerald-500/10 p-5 sm:p-6 transition-all">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
          </span>
          <h2 className="text-base font-bold text-slate-900">الإعلان النشط حالياً على شاشات أولياء الأمور</h2>
        </div>

        <div className="flex items-center gap-2">
          {announcement.gate_name && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">
              <MapPin className="w-3 h-3 text-blue-600" />
              <span>{announcement.gate_name}</span>
            </span>
          )}
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${meta.bgLight} ${meta.textColor}`}>
            {meta.statusText}
          </span>
        </div>
      </div>

      {/* The Active Message */}
      <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200/80 mb-4">
        <p className="text-lg sm:text-xl font-black text-slate-900 leading-relaxed">
          {announcement.message}
        </p>
      </div>

      {/* Meta details & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>منشور منذ: <strong className="text-slate-800">{relativeTime}</strong></span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>التوقيت: <strong className="text-slate-800">{formatArabicTime(announcement.created_at)}</strong></span>
        </div>

        {!showConfirmEnd ? (
          <button
            onClick={() => setShowConfirmEnd(true)}
            type="button"
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <StopCircle className="w-4 h-4 text-rose-600" />
            <span>إنهاء الحالة الحالية</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 p-1.5 rounded-xl">
            <span className="text-xs font-bold text-rose-800 px-1">تأكيد إنهاء العرض؟</span>
            <button
              onClick={async () => {
                await onEndAnnouncement();
                setShowConfirmEnd(false);
              }}
              disabled={isEnding}
              type="button"
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {isEnding ? 'جاري الإنهاء...' : 'نعم، إنهاء'}
            </button>
            <button
              onClick={() => setShowConfirmEnd(false)}
              type="button"
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-white transition-colors cursor-pointer"
            >
              تراجع
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
