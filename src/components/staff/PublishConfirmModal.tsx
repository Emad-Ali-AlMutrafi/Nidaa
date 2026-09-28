import { AnnouncementType } from '../../types/announcement';
import { ANNOUNCEMENT_TYPE_MAP } from '../../lib/quickAnnouncements';
import { Send, X, AlertTriangle, MapPin, Eye } from 'lucide-react';

interface Props {
  isOpen: boolean;
  message: string;
  type: AnnouncementType;
  gateName: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  isPublishing: boolean;
}

export function PublishConfirmModal({
  isOpen,
  message,
  type,
  gateName,
  onConfirm,
  onCancel,
  isPublishing,
}: Props) {
  if (!isOpen) return null;

  const meta = ANNOUNCEMENT_TYPE_MAP[type] || ANNOUNCEMENT_TYPE_MAP.START;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                تأكيد نشر الإعلان المباشر
              </h3>
              <p className="text-xs text-slate-500">
                هل تريد نشر هذا الإعلان لجميع أولياء الأمور الآن؟
              </p>
            </div>
          </div>

          <button
            onClick={onCancel}
            disabled={isPublishing}
            type="button"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preview Container */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <Eye className="w-4 h-4 text-emerald-600" />
            <span>معاينة الإعلان كما سيظهر في شاشة ولي الأمر:</span>
          </div>

          <div className={`p-5 rounded-2xl border ${meta.borderColor} ${meta.bgLight} relative shadow-xs`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${meta.dotColor}`} />
                <span className="text-xs font-bold text-slate-900">{meta.statusText}</span>
              </div>

              {gateName && (
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white border border-slate-200 text-xs font-bold text-slate-800">
                  <MapPin className="w-3 h-3 text-blue-600" />
                  <span>{gateName}</span>
                </div>
              )}
            </div>

            <p className="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed break-words">
              {message}
            </p>
          </div>

          <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            💡 ملاحظة: نشر هذا الإعلان سينهي تلقائياً أي إعلان سابق معروض حالياً، وسيتم تحديث جميع شاشات الهواتف المتصلة فوراً.
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            onClick={onCancel}
            disabled={isPublishing}
            type="button"
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-bold text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            إلغاء وتعديل
          </button>

          <button
            onClick={onConfirm}
            disabled={isPublishing}
            type="button"
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-600/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{isPublishing ? 'جاري النشر المباشر...' : 'تأكيد ونشر الآن'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
