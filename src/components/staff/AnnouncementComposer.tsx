import { useState, useEffect } from 'react';
import { AnnouncementType } from '../../types/announcement';
import { ANNOUNCEMENT_TYPE_MAP } from '../../lib/quickAnnouncements';
import { Send, Edit3, MapPin, AlertCircle, Sparkles } from 'lucide-react';

interface Props {
  initialMessage?: string;
  initialType?: AnnouncementType;
  initialGate?: string | null;
  gates?: string[];
  onPreviewPublish: (message: string, type: AnnouncementType, gateName: string | null) => void;
  isPublishing: boolean;
}

const DEFAULT_GATES = [
  'البوابة الرئيسية',
  'البوابة رقم 2 (الساحة الشرقية)',
  'بوابة الروضة والصفوف المبكرة',
  'بوابة مسار الحافلات',
];

export function AnnouncementComposer({
  initialMessage = '',
  initialType = 'START',
  initialGate = null,
  gates,
  onPreviewPublish,
  isPublishing,
}: Props) {
  const availableGates = gates && gates.length > 0 ? gates : DEFAULT_GATES;
  const [message, setMessage] = useState(initialMessage);
  const [type, setType] = useState<AnnouncementType>(initialType);
  const [gateName, setGateName] = useState<string | null>(initialGate);

  // Sync when initial values change (e.g. quick announcement selected)
  useEffect(() => {
    setMessage(initialMessage);
    if (initialType) setType(initialType);
    if (initialGate !== undefined) setGateName(initialGate);
  }, [initialMessage, initialType, initialGate]);

  const maxChars = 300;
  const remainingChars = maxChars - message.length;
  const isMessageValid = message.trim().length > 0 && remainingChars >= 0;

  const handleTypeSelect = (selectedType: AnnouncementType) => {
    setType(selectedType);
  };

  const handleClear = () => {
    setMessage('');
    setGateName(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMessageValid || isPublishing) return;
    onPreviewPublish(message.trim(), type, gateName);
  };

  const typesList: AnnouncementType[] = ['START', 'WAIT', 'PAUSED', 'GATE', 'INFO', 'ENDED'];

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Edit3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">كتابة وتخصيص الإعلان</h3>
            <p className="text-xs text-slate-500">
              صِغ رسالتك بحرية أو عدل الإعلان المختار
            </p>
          </div>
        </div>

        {message.trim() && (
          <button
            type="button"
            onClick={handleClear}
            className="text-xs text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
          >
            مسح النص
          </button>
        )}
      </div>

      {/* Semantic Announcement Type Selector */}
      <div className="mb-4">
        <label className="block text-xs font-bold text-slate-700 mb-2">
          تصنيف الحالة والإعلان:
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {typesList.map((t) => {
            const meta = ANNOUNCEMENT_TYPE_MAP[t];
            const isSelected = type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeSelect(t)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? `${meta.bgLight} ${meta.textColor} ${meta.borderColor} ring-2 ring-emerald-500`
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${meta.dotColor}`} />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Gate Selector (Optional) */}
      <div className="mb-4">
        <label className="block text-xs font-bold text-slate-700 mb-2">
          تحديد البوابة (اختياري):
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGateName(null)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              gateName === null
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            بدون بوابة محددة
          </button>
          {availableGates.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGateName(g)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1 transition-colors cursor-pointer ${
                gateName === g
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>{g}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Message Textarea */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="announcement-message" className="text-xs font-bold text-slate-700">
            نص الإعلان (سيظهر لجميع أولياء الأمور مباشرة):
          </label>
          <span
            className={`text-xs font-semibold ${
              remainingChars < 20 ? 'text-rose-600' : 'text-slate-500'
            }`}
          >
            متبقي {remainingChars} حرف
          </span>
        </div>

        <textarea
          id="announcement-message"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value.slice(0, maxChars))}
          placeholder="اكتب رسالة الإعلان هنا... مثلاً: بدأ انصراف طلاب المرحلة الثانوية، يرجى التوجه للبوابة الشرقية."
          className="w-full px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all resize-y leading-relaxed font-medium"
        />
      </div>

      {/* Submit Button */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <div className="text-xs text-slate-500 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>سيطلب النظام تأكيد النشر قبل الإرسال الفعلي لضمان الدقة</span>
        </div>

        <button
          type="submit"
          disabled={!isMessageValid || isPublishing}
          className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transition-all cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>معاينة ونشر الإعلان</span>
        </button>
      </div>
    </form>
  );
}
