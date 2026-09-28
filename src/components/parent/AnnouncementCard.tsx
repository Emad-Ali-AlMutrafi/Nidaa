import { useState, useEffect } from 'react';
import { Announcement } from '../../types/announcement';
import { ANNOUNCEMENT_TYPE_MAP } from '../../lib/quickAnnouncements';
import { formatArabicTime, formatArabicRelativeTime } from '../../lib/timeUtils';
import { Clock, MapPin, CheckCircle2, PauseCircle, PlayCircle, AlertCircle, Sparkles } from 'lucide-react';

interface Props {
  announcement: Announcement;
  isNew?: boolean;
}

export function AnnouncementCard({ announcement, isNew = false }: Props) {
  const meta = ANNOUNCEMENT_TYPE_MAP[announcement.type] || ANNOUNCEMENT_TYPE_MAP.START;
  const [relativeTime, setRelativeTime] = useState(() => formatArabicRelativeTime(announcement.created_at));

  // Dynamically update relative time ticker every 5 seconds
  useEffect(() => {
    setRelativeTime(formatArabicRelativeTime(announcement.created_at));
    const interval = setInterval(() => {
      setRelativeTime(formatArabicRelativeTime(announcement.created_at));
    }, 5000);
    return () => clearInterval(interval);
  }, [announcement.created_at]);

  const renderIcon = () => {
    switch (announcement.type) {
      case 'START':
        return <PlayCircle className="w-6 h-6 text-emerald-600 animate-pulse" />;
      case 'WAIT':
        return <Clock className="w-6 h-6 text-amber-600" />;
      case 'PAUSED':
        return <PauseCircle className="w-6 h-6 text-rose-600" />;
      case 'GATE':
        return <MapPin className="w-6 h-6 text-blue-600" />;
      case 'ENDED':
        return <CheckCircle2 className="w-6 h-6 text-slate-500" />;
      default:
        return <AlertCircle className="w-6 h-6 text-sky-600" />;
    }
  };

  return (
    <article
      aria-live="polite"
      className={`w-full bg-white rounded-2xl border ${meta.borderColor} shadow-lg shadow-slate-200/50 overflow-hidden transition-all duration-300 relative ${
        isNew ? 'ring-4 ring-emerald-400/30' : ''
      }`}
    >
      {/* Top Status Header Bar */}
      <div className={`px-5 py-3.5 flex items-center justify-between border-b ${meta.borderColor} ${meta.bgLight}`}>
        <div className="flex items-center gap-3">
          <div className="shrink-0">{renderIcon()}</div>
          <div>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${meta.dotColor} animate-pulse`} />
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                {meta.statusText}
              </h2>
            </div>
            <span className="text-xs text-slate-500 font-medium">حالة الانصراف الحالية</span>
          </div>
        </div>

        {announcement.gate_name && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/90 border border-slate-200 text-xs font-semibold text-slate-700 shadow-2xs">
            <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="truncate max-w-[120px] sm:max-w-[180px]">{announcement.gate_name}</span>
          </div>
        )}
      </div>

      {/* Main Announcement Message Area */}
      <div className="p-6 sm:p-8 text-center bg-radial from-slate-50/50 to-white">
        <p className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 leading-relaxed tracking-normal break-words">
          {announcement.message}
        </p>

        {isNew && (
          <div className="inline-flex items-center gap-1.5 mt-4 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold animate-bounce">
            <Sparkles className="w-3.5 h-3.5" />
            <span>تحديث جديد مباشر</span>
          </div>
        )}
      </div>

      {/* Bottom Timestamps & Live Guarantee */}
      <footer className="px-5 py-3.5 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-medium">
        <div className="flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>آخر تحديث:</span>
          <time className="font-semibold text-slate-800">
            {formatArabicTime(announcement.created_at)}
          </time>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="text-emerald-700 font-semibold">{relativeTime}</span>
        </div>

        <div className="flex items-center gap-1 text-[11px] text-slate-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span>تحديث فوري دون إعادة تحميل</span>
        </div>
      </footer>
    </article>
  );
}
