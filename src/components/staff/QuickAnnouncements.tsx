import { QUICK_ANNOUNCEMENTS } from '../../lib/quickAnnouncements';
import { QuickAnnouncementItem } from '../../types/announcement';
import { Zap, Play, Clock, Pause, MapPin, Bus, CheckCircle2 } from 'lucide-react';

interface Props {
  onSelectQuick: (item: QuickAnnouncementItem) => void;
  selectedId?: string | null;
}

export function QuickAnnouncements({ onSelectQuick, selectedId }: Props) {
  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'start':
        return <Play className="w-4 h-4 text-emerald-600 fill-emerald-600" />;
      case 'wait':
        return <Clock className="w-4 h-4 text-amber-600" />;
      case 'paused':
        return <Pause className="w-4 h-4 text-rose-600" />;
      case 'gate':
        return <MapPin className="w-4 h-4 text-blue-600" />;
      case 'bus':
        return <Bus className="w-4 h-4 text-sky-600" />;
      case 'ended':
        return <CheckCircle2 className="w-4 h-4 text-slate-600" />;
      default:
        return <Zap className="w-4 h-4 text-emerald-600" />;
    }
  };

  const getButtonStyles = (category: string, isSelected: boolean) => {
    if (isSelected) {
      return 'ring-2 ring-emerald-500 bg-emerald-50/80 border-emerald-300 text-slate-900';
    }

    switch (category) {
      case 'start':
        return 'bg-emerald-50/50 hover:bg-emerald-50 border-emerald-200/90 text-emerald-950 hover:border-emerald-300';
      case 'wait':
        return 'bg-amber-50/50 hover:bg-amber-50 border-amber-200/90 text-amber-950 hover:border-amber-300';
      case 'paused':
        return 'bg-rose-50/50 hover:bg-rose-50 border-rose-200/90 text-rose-950 hover:border-rose-300';
      case 'gate':
        return 'bg-blue-50/50 hover:bg-blue-50 border-blue-200/90 text-blue-950 hover:border-blue-300';
      case 'bus':
        return 'bg-sky-50/50 hover:bg-sky-50 border-sky-200/90 text-sky-950 hover:border-sky-300';
      case 'ended':
        return 'bg-slate-100/70 hover:bg-slate-100 border-slate-300 text-slate-900';
      default:
        return 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800';
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              الإعلانات الجاهزة السريعة
            </h3>
            <p className="text-xs text-slate-500">
              اضغط على أي إعلان لتعبئته في مسودة الرسالة وتعديله قبل النشر
            </p>
          </div>
        </div>

        <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">
          حماية من النشر غير المقصود
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {QUICK_ANNOUNCEMENTS.map((item) => {
          const isSelected = selectedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectQuick(item)}
              className={`p-3 rounded-xl border text-right transition-all flex flex-col justify-between gap-1.5 cursor-pointer min-h-[70px] ${getButtonStyles(
                item.category,
                isSelected
              )}`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs sm:text-sm font-bold truncate">
                  {item.title}
                </span>
                <span className="shrink-0 mr-1.5">{getCategoryIcon(item.category)}</span>
              </div>
              <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                {item.message}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
