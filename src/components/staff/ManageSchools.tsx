import { useState, useRef } from 'react';
import { SchoolRecord, SenderAccount } from '../../types/announcement';
import {
  createSchool,
  updateSchool,
  deleteSchool,
  uploadSchoolLogo,
  createSender,
} from '../../lib/api';
import {
  Building2,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  Upload,
  X,
  Power,
  School,
  Image as ImageIcon,
  ShieldCheck,
  Key,
  SlidersHorizontal,
} from 'lucide-react';

interface Props {
  schools: SchoolRecord[];
  isLoading: boolean;
  selectedSchoolId: string | null;
  onSelectSchool: (school: SchoolRecord) => void;
  onRefreshSchools: () => Promise<void>;
  onPreviewSchoolPage: (slug: string) => void;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
}

const DEFAULT_GATES = [
  'البوابة الرئيسية',
  'البوابة رقم 2 (الساحة الشرقية)',
  'بوابة مسار الحافلات',
];

function generateTempPass(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let res = 'Tmp@';
  for (let i = 0; i < 5; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

export function ManageSchools({
  schools,
  isLoading,
  selectedSchoolId,
  onSelectSchool,
  onRefreshSchools,
  onPreviewSchoolPage,
  onSuccessNotice,
  onErrorNotice,
}: Props) {
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<SchoolRecord | null>(null);
  const [confirmDeleteSchool, setConfirmDeleteSchool] = useState<SchoolRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Modal form state
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [subTitle, setSubTitle] = useState('نظام متابعة انصراف الطلاب المباشر');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [gates, setGates] = useState<string[]>(DEFAULT_GATES);
  const [newGate, setNewGate] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Optional initial school admin creation (only when creating a new school)
  const [createAdminAccount, setCreateAdminAccount] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminTempPass, setAdminTempPass] = useState(() => generateTempPass());

  // Newly created school admin credentials banner
  const [createdAdminBanner, setCreatedAdminBanner] = useState<{
    schoolName: string;
    sender: SenderAccount;
    tempPass: string;
  } | null>(null);
  const [copiedAdminCreds, setCopiedAdminCreds] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const getSchoolUrl = (schoolSlug: string) => {
    if (schoolSlug === 'main') return `${origin}/`;
    return `${origin}/s/${schoolSlug}`;
  };

  const handleCopyUrl = (schoolSlug: string) => {
    const url = getSchoolUrl(schoolSlug);
    navigator.clipboard.writeText(url);
    setCopiedSlug(schoolSlug);
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  const openCreateModal = () => {
    setEditingSchool(null);
    setName('');
    setSlug('');
    setSubTitle('نظام متابعة انصراف الطلاب المباشر');
    setLogoUrl(null);
    setGates(DEFAULT_GATES);
    setNewGate('');
    setCreateAdminAccount(false);
    setAdminName('');
    setAdminEmail('');
    setAdminTempPass(generateTempPass());
    setIsModalOpen(true);
  };

  const openEditModal = (school: SchoolRecord) => {
    setEditingSchool(school);
    setName(school.name);
    setSlug(school.slug);
    setSubTitle(school.sub_title || 'نظام متابعة انصراف الطلاب المباشر');
    setLogoUrl(school.logo_url || null);
    setGates(school.gates && school.gates.length > 0 ? school.gates : DEFAULT_GATES);
    setNewGate('');
    setCreateAdminAccount(false);
    setIsModalOpen(true);
  };

  const handleSlugInput = (val: string) => {
    const sanitized = val
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-');
    setSlug(sanitized);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const res = await uploadSchoolLogo(file, slug || 'school');
      if (res.success && res.logoUrl) {
        setLogoUrl(res.logoUrl);
        onSuccessNotice('تم رفع وتجهيز شعار المدرسة بنجاح');
      } else {
        onErrorNotice(res.error || 'تعذر معالجة صورة الشعار');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء رفع الشعار');
    } finally {
      setIsUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddGateToModal = () => {
    const trimmed = newGate.trim();
    if (!trimmed) return;
    if (!gates.includes(trimmed)) {
      setGates((prev) => [...prev, trimmed]);
    }
    setNewGate('');
  };

  const handleRemoveGateFromModal = (gateName: string) => {
    if (gates.length <= 1) return;
    setGates((prev) => prev.filter((g) => g !== gateName));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onErrorNotice('الرجاء إدخال اسم المدرسة');
      return;
    }

    const cleanSlug = slug.trim().replace(/^-+|-+$/g, '');
    if (!cleanSlug || cleanSlug.length < 2) {
      onErrorNotice('الرابط المختصر للمدرسة يجب أن يكون بالإنجليزية (حرفين على الأقل)');
      return;
    }

    if (createAdminAccount && !editingSchool) {
      if (!adminName.trim() || !adminEmail.trim() || adminTempPass.trim().length < 6) {
        onErrorNotice('يرجى إكمال بيانات مشرف المدرسة (الاسم، البريد، كلمة مرور 6 خانات على الأقل)');
        return;
      }
    }

    setIsSaving(true);
    try {
      if (editingSchool) {
        const res = await updateSchool(editingSchool.id, {
          name: name.trim(),
          slug: editingSchool.slug === 'main' ? 'main' : cleanSlug,
          sub_title: subTitle.trim(),
          logo_url: logoUrl,
          gates,
        });

        if (res.success && res.school) {
          await onRefreshSchools();
          onSuccessNotice(`تم تحديث بيانات مدرسة "${res.school.name}" بنجاح`);
          setIsModalOpen(false);
        } else {
          onErrorNotice(res.error || 'تعذر تحديث بيانات المدرسة');
        }
      } else {
        const res = await createSchool({
          name: name.trim(),
          slug: cleanSlug,
          sub_title: subTitle.trim(),
          logo_url: logoUrl,
          gates,
          is_active: true,
        });

        if (res.success && res.school) {
          const newSchool = res.school;
          if (createAdminAccount) {
            const adminRes = await createSender({
              name: adminName.trim(),
              email: adminEmail.trim().toLowerCase(),
              temp_password: adminTempPass.trim(),
              is_active: true,
              role: 'admin',
              school_id: newSchool.id,
            });
            if (adminRes.success && adminRes.sender) {
              setCreatedAdminBanner({
                schoolName: newSchool.name,
                sender: adminRes.sender,
                tempPass: adminTempPass.trim(),
              });
            } else {
              onErrorNotice(
                `تم إنشاء المدرسة ولكن تعذر إنشاء حساب المشرف: ${adminRes.error || ''}`
              );
            }
          }

          await onRefreshSchools();
          onSelectSchool(newSchool);
          onSuccessNotice(`تم إنشاء مدرسة "${newSchool.name}" برابط مستقل /s/${newSchool.slug}`);
          setIsModalOpen(false);
        } else {
          onErrorNotice(res.error || 'تعذر إنشاء المدرسة');
        }
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء حفظ بيانات المدرسة');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (school: SchoolRecord) => {
    if (school.slug === 'main') return;
    const res = await updateSchool(school.id, { is_active: !school.is_active });
    if (res.success) {
      await onRefreshSchools();
      onSuccessNotice(
        !school.is_active
          ? `تم تفعيل صفحة مدرسة "${school.name}"`
          : `تم تعطيل صفحة مدرسة "${school.name}" مؤقتاً`
      );
    } else {
      onErrorNotice(res.error || 'تعذر تغيير حالة المدرسة');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteSchool) return;
    setIsDeleting(true);
    try {
      const res = await deleteSchool(confirmDeleteSchool.id);
      if (res.success) {
        onSuccessNotice(`تم حذف مدرسة "${confirmDeleteSchool.name}" بنجاح`);
        setConfirmDeleteSchool(null);
        await onRefreshSchools();
      } else {
        onErrorNotice(res.error || 'تعذر حذف المدرسة');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء حذف المدرسة');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  إدارة المدارس والصفحات المستقلة
                </h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold border border-blue-200">
                  {schools.length} مدرسة
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                لكل مدرسة رابط مستقل (<span dir="ltr" className="font-mono">/s/slug</span>) وشعار خاص ورمز QR وبث معزول تماماً عن المدارس الأخرى.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة مدرسة جديدة</span>
          </button>
        </div>
      </div>

      {/* Created School Admin Credentials Banner */}
      {createdAdminBanner && (
        <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-bold text-emerald-950">
                  تم إنشاء حساب مشرف لمدرسة: {createdAdminBanner.schoolName}
                </h4>
                <p className="text-xs text-emerald-800 mt-1">
                  شارك بيانات الدخول مع مشرف المدرسة (سيُطلب منه تغيير كلمة المرور عند الدخول الأول):
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs">
                  <span className="bg-white px-2.5 py-1 rounded-lg border border-emerald-200 text-slate-800">
                    البريد: <strong>{createdAdminBanner.sender.email}</strong>
                  </span>
                  <span className="bg-white px-2.5 py-1 rounded-lg border border-emerald-200 text-slate-800">
                    كلمة المرور المؤقتة: <strong className="text-amber-700">{createdAdminBanner.tempPass}</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const text = `بيانات دخول مشرف مدرسة ${createdAdminBanner.schoolName} في موقع Nidaa:\nالبريد: ${createdAdminBanner.sender.email}\nكلمة المرور المؤقتة: ${createdAdminBanner.tempPass}`;
                  navigator.clipboard.writeText(text);
                  setCopiedAdminCreds(true);
                  setTimeout(() => setCopiedAdminCreds(false), 2000);
                }}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedAdminCreds ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedAdminCreds ? 'تم النسخ!' : 'نسخ البيانات'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedAdminBanner(null)}
                className="px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schools Grid */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500">جاري تحميل قائمة المدارس...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schools.map((school) => {
            const isSelected = school.id === selectedSchoolId;
            const fullUrl = getSchoolUrl(school.slug);
            const shortPath = school.slug === 'main' ? '/' : `/s/${school.slug}`;

            return (
              <div
                key={school.id}
                className={`bg-white rounded-2xl border p-5 transition-all shadow-xs flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {school.logo_url ? (
                        <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          <img
                            src={school.logo_url}
                            alt={school.name}
                            className="w-full h-full object-contain rounded-lg"
                          />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center shrink-0">
                          <School className="w-6 h-6" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-slate-900 text-base truncate">
                            {school.name}
                          </h4>
                          {school.slug === 'main' && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold border border-slate-200">
                              المدرسة الرئيسية
                            </span>
                          )}
                          {isSelected && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                              المحددة حالياً
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {school.sub_title}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                        school.is_active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {school.is_active ? 'مفعلة' : 'معطلة'}
                    </span>
                  </div>

                  {/* School URL box */}
                  <div className="mt-4 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-[10px] text-slate-400 font-bold">
                        الرابط المستقل لأولياء الأمور:
                      </span>
                      <span className="text-xs font-mono text-slate-700 block truncate" dir="ltr">
                        {shortPath}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(school.slug)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        title={`نسخ ${fullUrl}`}
                      >
                        {copiedSlug === school.slug ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedSlug === school.slug ? 'تم النسخ' : 'نسخ'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPreviewSchoolPage(school.slug)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        title="فتح صفحة أولياء الأمور لهذه المدرسة"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>معاينة</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectSchool(school)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white'
                        : 'bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{isSelected ? 'قيد الإدارة والعمل' : 'إدارة المدرسة والبث'}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(school)}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>تعديل والشعار</span>
                    </button>

                    {school.slug !== 'main' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(school)}
                          className={`p-1.5 rounded-xl border cursor-pointer transition-colors ${
                            school.is_active
                              ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                          }`}
                          title={school.is_active ? 'تعطيل صفحة المدرسة' : 'تفعيل صفحة المدرسة'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSchool(school)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="حذف المدرسة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit School Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
        >
          <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden my-8">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingSchool ? `تعديل بيانات: ${editingSchool.name}` : 'إضافة مدرسة جديدة'}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Name & Slug */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    اسم المدرسة:
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: مدارس البيان الأهلية"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:border-blue-500 focus:bg-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الرابط المختصر (بالإنجليزي):
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    disabled={editingSchool?.slug === 'main'}
                    value={slug}
                    onChange={(e) => handleSlugInput(e.target.value)}
                    placeholder="al-bayan"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono text-slate-900 focus:border-blue-500 focus:bg-white outline-none disabled:opacity-60"
                  />
                  <p className="text-[11px] text-slate-500 mt-1" dir="ltr">
                    {slug ? (slug === 'main' ? '/' : `/s/${slug}`) : '/s/school-name'}
                  </p>
                </div>
              </div>

              {/* Subtitle */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الوصف الفرعي الظاهر أسفل اسم المدرسة:
                </label>
                <input
                  type="text"
                  required
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:border-blue-500 focus:bg-white outline-none"
                />
              </div>

              {/* School Logo Upload */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="block text-xs font-bold text-slate-700">
                  شعار المدرسة (Logo):
                </label>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden p-1 shrink-0">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="معاينة الشعار"
                        className="w-full h-full object-contain rounded-lg"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 min-w-[200px] space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleLogoFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingLogo}
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                        <span>{isUploadingLogo ? 'جاري الرفع...' : 'رفع صورة الشعار'}</span>
                      </button>

                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoUrl(null)}
                          className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          إزالة الشعار
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      يظهر الشعار في شاشة أولياء الأمور وفي ملصق رمز QR المطبوع.
                    </p>
                  </div>
                </div>
              </div>

              {/* Gates */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  بوابات الانصراف الخاصة بالمدرسة:
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {gates.map((g) => (
                    <span
                      key={g}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 text-xs font-semibold"
                    >
                      <span>{g}</span>
                      {gates.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveGateFromModal(g)}
                          className="text-blue-500 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newGate}
                    onChange={(e) => setNewGate(e.target.value)}
                    placeholder="إضافة بوابة جديدة..."
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddGateToModal}
                    className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    إضافة
                  </button>
                </div>
              </div>

              {/* Optional Admin Account on Create */}
              {!editingSchool && (
                <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                  <label className="flex items-center gap-2 cursor-pointer text-xs sm:text-sm font-bold text-emerald-950">
                    <input
                      type="checkbox"
                      checked={createAdminAccount}
                      onChange={(e) => setCreateAdminAccount(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded"
                    />
                    <span>إنشاء حساب مشرف خاص بهذه المدرسة الآن (اختياري)</span>
                  </label>

                  {createAdminAccount && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-emerald-200/80">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          اسم المشرف:
                        </label>
                        <input
                          type="text"
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          placeholder="أ. محمد العتيبي"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          البريد الإلكتروني:
                        </label>
                        <input
                          type="email"
                          dir="ltr"
                          value={adminEmail}
                          onChange={(e) => setAdminEmail(e.target.value)}
                          placeholder="admin@school.edu"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-900 outline-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          كلمة المرور المؤقتة:
                        </label>
                        <div className="flex items-center gap-2">
                          <Key className="w-4 h-4 text-amber-600 shrink-0" />
                          <input
                            type="text"
                            dir="ltr"
                            value={adminTempPass}
                            onChange={(e) => setAdminTempPass(e.target.value)}
                            className="flex-1 px-3 py-2 bg-amber-50 border border-amber-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? 'جاري الحفظ...' : editingSchool ? 'حفظ التعديلات' : 'إنشاء المدرسة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteSchool && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              تأكيد حذف المدرسة
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              هل أنت متأكد من رغبتك في حذف مدرسة <strong>{confirmDeleteSchool.name}</strong>؟ سيتم حذف جميع الإعلانات المرتبطة بها نهائياً.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSchool(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'جاري الحذف...' : 'نعم، حذف المدرسة'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
