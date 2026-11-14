import { useState, useEffect } from 'react';
import { QUICK_ANNOUNCEMENTS } from '../../lib/quickAnnouncements';
import { fetchQuickAnnouncements, saveQuickAnnouncements } from '../../lib/api';
import { AnnouncementType, QuickAnnouncementItem } from '../../types/announcement';
import {
  Zap,
  Play,
  Clock,
  Pause,
  MapPin,
  Bus,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  RotateCcw,
  Check,
  X,
} from 'lucide-react';

interface Props {
  onSelectQuick: (item: QuickAnnouncementItem) => void;
  selectedId?: string | null;
  schoolId?: string | null;
  onSuccessNotice?: (msg: string) => void;
  onErrorNotice?: (msg: string) => void;
}

const CATEGORY_OPTIONS: Array<{
  category: QuickAnnouncementItem['category'];
  type: AnnouncementType;
  label: string;
  dotColor: string;
}> = [
  { category: 'start', type: 'START', label: 'بدء الانصراف (أخضر)', dotColor: 'bg-emerald-500' },
  { category: 'wait', type: 'WAIT', label: 'يرجى الانتظار (أصفر)', dotColor: 'bg-amber-500' },
  { category: 'paused', type: 'PAUSED', label: 'توقف مؤقت (أحمر)', dotColor: 'bg-rose-500' },
  { category: 'gate', type: 'GATE', label: 'التوجه للبوابة (أزرق)', dotColor: 'bg-blue-500' },
  { category: 'bus', type: 'INFO', label: 'حافلات / تنبيه (سماوي)', dotColor: 'bg-sky-500' },
  { category: 'ended', type: 'ENDED', label: 'انتهاء الانصراف (رمادي)', dotColor: 'bg-slate-400' },
];

export function QuickAnnouncements({
  onSelectQuick,
  selectedId,
  schoolId = null,
  onSuccessNotice,
  onErrorNotice,
}: Props) {
  const [items, setItems] = useState<QuickAnnouncementItem[]>(QUICK_ANNOUNCEMENTS);
  const [isEditMode, setIsEditMode] = useState(false);

  // Modal state for adding/editing a quick announcement
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<QuickAnnouncementItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formCategory, setFormCategory] = useState<QuickAnnouncementItem['category']>('start');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetchQuickAnnouncements(schoolId)
      .then((loaded) => {
        if (mounted && loaded.length > 0) {
          setItems(loaded);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [schoolId]);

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
    if (isSelected && !isEditMode) {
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

  const openEditModal = (item: QuickAnnouncementItem) => {
    setEditingItem(item);
    setFormTitle(item.title);
    setFormMessage(item.message);
    setFormCategory(item.category);
    setModalOpen(true);
  };

  const openAddModal = () => {
    setEditingItem(null);
    setFormTitle('');
    setFormMessage('');
    setFormCategory('start');
    setModalOpen(true);
  };

  const persistUpdatedItems = async (nextItems: QuickAnnouncementItem[], successMsg: string) => {
    setIsSaving(true);
    try {
      const res = await saveQuickAnnouncements(nextItems, schoolId);
      setItems(res.items);
      onSuccessNotice?.(
        res.savedToDb
          ? successMsg
          : `${successMsg} (تم الحفظ على هذا الجهاز)`
      );
    } catch {
      onErrorNotice?.('تعذر حفظ التعديلات على الإعلانات الجاهزة');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = formTitle.trim();
    const trimmedMessage = formMessage.trim();
    if (!trimmedTitle || !trimmedMessage) {
      onErrorNotice?.('يرجى إدخال عنوان ونص الإعلان الجاهز');
      return;
    }

    const catMeta =
      CATEGORY_OPTIONS.find((c) => c.category === formCategory) || CATEGORY_OPTIONS[0];

    let nextItems: QuickAnnouncementItem[];
    if (editingItem) {
      nextItems = items.map((it) =>
        it.id === editingItem.id
          ? {
              ...it,
              title: trimmedTitle,
              message: trimmedMessage,
              category: catMeta.category,
              type: catMeta.type,
            }
          : it
      );
    } else {
      const newItem: QuickAnnouncementItem = {
        id: `custom-${Date.now()}`,
        title: trimmedTitle,
        message: trimmedMessage,
        category: catMeta.category,
        type: catMeta.type,
      };
      nextItems = [...items, newItem];
    }

    await persistUpdatedItems(
      nextItems,
      editingItem ? 'تم تعديل الإعلان الجاهز بنجاح' : 'تمت إضافة الإعلان الجاهز بنجاح'
    );
    setModalOpen(false);
  };

  const handleDeleteItem = async (itemId: string) => {
    if (items.length <= 1) {
      onErrorNotice?.('يجب بقاء إعلان جاهز واحد على الأقل');
      return;
    }
    const nextItems = items.filter((it) => it.id !== itemId);
    await persistUpdatedItems(nextItems, 'تم حذف الإعلان الجاهز');
  };

  const handleResetDefaults = async () => {
    await persistUpdatedItems(QUICK_ANNOUNCEMENTS, 'تمت استعادة الإعلانات الجاهزة الافتراضية');
    setConfirmResetOpen(false);
    setIsEditMode(false);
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
              {isEditMode
                ? 'وضع التعديل: اضغط على أي بطاقة لتعديلها أو أضف بطاقة جديدة'
                : 'اضغط على أي إعلان لتعبئته في مسودة الرسالة وتعديله قبل النشر'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isEditMode ? (
            <>
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">
                حماية من النشر غير المقصود
              </span>
              <button
                type="button"
                onClick={() => setIsEditMode(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200"
                title="تعديل أو إضافة إعلانات جاهزة سريعة"
              >
                <Pencil className="w-3.5 h-3.5 text-slate-600" />
                <span>تعديل</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={openAddModal}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة إعلان</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="إرجاع الإعلانات الجاهزة إلى القائمة الافتراضية"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>استعادة الافتراضي</span>
              </button>

              <button
                type="button"
                onClick={() => setIsEditMode(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>تم</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Reset Defaults Confirmation */}
      {confirmResetOpen && (
        <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-amber-950">
            هل تريد استعادة جميع الإعلانات الجاهزة الافتراضية؟ سيتم استبدال التعديلات الحالية.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleResetDefaults}
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              نعم، استعادة
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {items.map((item) => {
          const isSelected = selectedId === item.id;
          return (
            <div
              key={item.id}
              className={`relative rounded-xl border text-right transition-all flex flex-col justify-between gap-1.5 min-h-[70px] ${getButtonStyles(
                item.category,
                isSelected
              )} ${isEditMode ? 'ring-1 ring-slate-300' : ''}`}
            >
              <button
                type="button"
                onClick={() => (isEditMode ? openEditModal(item) : onSelectQuick(item))}
                className="w-full h-full p-3 text-right flex flex-col justify-between gap-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="text-xs sm:text-sm font-bold truncate">
                    {item.title}
                  </span>
                  <span className="shrink-0 mr-1.5">{getCategoryIcon(item.category)}</span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                  {item.message}
                </p>
              </button>

              {isEditMode && (
                <div className="px-3 pb-2.5 pt-1 border-t border-black/5 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3 text-blue-600" />
                    <span>تعديل</span>
                  </button>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      className="px-2 py-1 rounded-lg bg-white/90 hover:bg-rose-50 border border-slate-200 text-rose-600 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      title="حذف هذا الإعلان الجاهز"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add / Edit Quick Announcement Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? 'تعديل الإعلان الجاهز' : 'إضافة إعلان جاهز جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان البطاقة:
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: 🟢 انصراف الصف الثالث ثانوي"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:border-emerald-500 focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تصنيف الحالة واللون:
                </label>
                <select
                  value={formCategory}
                  onChange={(e) =>
                    setFormCategory(e.target.value as QuickAnnouncementItem['category'])
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:border-emerald-500 focus:bg-white outline-none"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.category} value={opt.category}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    نص الإعلان الجاهز:
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {300 - formMessage.length} حرف متبقي
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  value={formMessage}
                  onChange={(e) => setFormMessage(e.target.value.slice(0, 300))}
                  placeholder="اكتب نص الإعلان الذي سيُعبأ تلقائياً عند الضغط على البطاقة..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:border-emerald-500 focus:bg-white outline-none resize-y"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? 'جاري الحفظ...' : 'حفظ الإعلان'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
