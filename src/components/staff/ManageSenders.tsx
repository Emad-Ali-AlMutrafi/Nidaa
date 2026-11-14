import { useState, useEffect } from 'react';
import { SenderAccount, SchoolRecord } from '../../types/announcement';
import {
  fetchSenders,
  toggleSenderStatus,
  resetSenderPassword,
  deleteSender,
  updateSenderName,
  updateSenderSchool,
} from '../../lib/api';
import { AddSenderModal } from './AddSenderModal';
import {
  Users,
  UserPlus,
  Key,
  ShieldCheck,
  Power,
  RotateCw,
  Trash2,
  Copy,
  Check,
  Clock,
  Pencil,
  Building2,
  ArrowLeftRight,
} from 'lucide-react';

interface Props {
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
  isSuperAdmin?: boolean;
  schools?: SchoolRecord[];
  selectedSchoolId?: string | null;
  currentUserId?: string;
}

export function ManageSenders({
  onSuccessNotice,
  onErrorNotice,
  isSuperAdmin = false,
  schools = [],
  selectedSchoolId = null,
  currentUserId,
}: Props) {
  const [senders, setSenders] = useState<SenderAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [filterBySelectedSchool, setFilterBySelectedSchool] = useState(true);

  // Success alert showing temporary credentials right after creation
  const [newlyCreatedInfo, setNewlyCreatedInfo] = useState<{
    sender: SenderAccount;
    tempPass: string;
  } | null>(null);

  const [copiedPass, setCopiedPass] = useState(false);

  // Reset password modal state
  const [resettingSender, setResettingSender] = useState<SenderAccount | null>(null);
  const [newTempPass, setNewTempPass] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  // Edit sender name state
  const [editingSender, setEditingSender] = useState<SenderAccount | null>(null);
  const [editNameValue, setEditNameValue] = useState('');
  const [isUpdatingName, setIsUpdatingName] = useState(false);

  // Transfer sender school state (Super Admin only)
  const [transferringSender, setTransferringSender] = useState<SenderAccount | null>(null);
  const [targetSchoolId, setTargetSchoolId] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);

  const handleConfirmTransferSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferringSender || !targetSchoolId) return;
    if (targetSchoolId === transferringSender.school_id) {
      setTransferringSender(null);
      return;
    }

    setIsTransferring(true);
    try {
      const res = await updateSenderSchool(transferringSender.id, targetSchoolId);
      if (res.success) {
        const targetSchool = schools.find((s) => s.id === targetSchoolId);
        onSuccessNotice(
          `تم نقل "${transferringSender.name}" إلى مدرسة "${targetSchool?.name || 'الجديدة'}" بنجاح`
        );
        setTransferringSender(null);
        await loadSenders();
      } else {
        onErrorNotice(res.error || 'تعذر نقل الحساب إلى المدرسة المختارة');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setIsTransferring(false);
    }
  };

  const handleConfirmUpdateName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSender || !editNameValue.trim()) return;
    setIsUpdatingName(true);
    try {
      const res = await updateSenderName(editingSender.id, editNameValue.trim());
      if (res.success) {
        setSenders((prev) =>
          prev.map((s) => (s.id === editingSender.id ? { ...s, name: editNameValue.trim() } : s))
        );
        onSuccessNotice(`تم تعديل اسم المرسل إلى "${editNameValue.trim()}" بنجاح`);
        setEditingSender(null);
      } else {
        onErrorNotice(res.error || 'تعذر تعديل اسم المرسل');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setIsUpdatingName(false);
    }
  };

  const effectiveFilterSchoolId =
    isSuperAdmin && !filterBySelectedSchool ? null : selectedSchoolId;

  const loadSenders = async () => {
    setIsLoading(true);
    try {
      const res = await fetchSenders(effectiveFilterSchoolId);
      if (res.senders) {
        setSenders(res.senders);
      } else if (res.error) {
        onErrorNotice(res.error);
      }
    } catch {
      onErrorNotice('تعذر تحميل قائمة المرسلين');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSenders();
  }, [effectiveFilterSchoolId]);

  const handleToggleStatus = async (sender: SenderAccount) => {
    try {
      const res = await toggleSenderStatus(sender.id, !sender.is_active);
      if (res.success && res.sender) {
        setSenders((prev) =>
          prev.map((s) => (s.id === sender.id ? { ...s, is_active: res.sender!.is_active } : s))
        );
        onSuccessNotice(
          res.sender.is_active
            ? `تم تفعيل حساب ${sender.name} بنجاح`
            : `تم تعطيل حساب ${sender.name} بنجاح`
        );
      } else {
        onErrorNotice(res.error || 'تعذر تعديل حالة الحساب');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء تعديل الحالة');
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resettingSender || !newTempPass || newTempPass.length < 6) return;

    setIsResetting(true);
    try {
      const res = await resetSenderPassword(resettingSender.id, newTempPass);
      if (res.success) {
        onSuccessNotice(
          `تم إعادة تعيين كلمة المرور للمرسل ${resettingSender.name}. سيُطلب منه تغييرها عند الدخول.`
        );
        setNewlyCreatedInfo({
          sender: resettingSender,
          tempPass: newTempPass,
        });
        setResettingSender(null);
        setNewTempPass('');
        loadSenders();
      } else {
        onErrorNotice(res.error || 'تعذر إعادة تعيين كلمة المرور');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setIsResetting(false);
    }
  };

  const handleDelete = async (sender: SenderAccount) => {
    if (!window.confirm(`هل أنت متأكد من رغبتك في حذف حساب "${sender.name}" نهائياً؟`)) {
      return;
    }

    try {
      const res = await deleteSender(sender.id);
      if (res.success) {
        setSenders((prev) => prev.filter((s) => s.id !== sender.id));
        onSuccessNotice(`تم حذف حساب ${sender.name}`);
      } else {
        onErrorNotice(res.error || 'تعذر حذف الحساب');
      }
    } catch {
      onErrorNotice('حدث خطأ أثناء حذف الحساب');
    }
  };

  const handleCopyCredentials = (email: string, pass: string) => {
    const text = `بيانات الدخول لنظام انصراف الطلاب:\nالبريد: ${email}\nكلمة المرور المؤقتة: ${pass}\nملاحظة: سيُطلب منك تعيين كلمة مرور جديدة فور تسجيل الدخول الأول.`;
    navigator.clipboard.writeText(text);
    setCopiedPass(true);
    setTimeout(() => setCopiedPass(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner and Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  إدارة المرسلين المصرح لهم
                </h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                  {senders.length} حساب
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                حسابات المرسلين مُدارة بالكامل من قِبل إدارة المدرسة، ولا يُسمح بالتسجيل الذاتي.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsAddModalOpen(true)}
              type="button"
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة مرسل جديد</span>
            </button>
          </div>
        </div>

        {/* Security Policy Reminder Notice */}
        <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed font-medium">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            <strong>سياسة أمان حسابات المدرسة:</strong> يتم توليد كلمة مرور مؤقتة لكل مرسل جديد وتخزينها بشكل مشفر وآمن. وعند أول تسجيل دخول للمرسل، تظهر له شاشة إلزامية لتعيين كلمة مروره الدائمة قبل السماح له بالوصول لصفحة الإرسال.
          </span>
        </div>
      </div>

      {/* Newly Created Temporary Password Banner */}
      {newlyCreatedInfo && (
        <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-5 shadow-sm animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Check className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-bold text-emerald-950">
                  تم إنشاء حساب المرسل: {newlyCreatedInfo.sender.name}
                </h4>
                <p className="text-xs text-emerald-800 mt-1">
                  شارك بيانات الدخول أدناه مع المرسل (سيُطلب منه تغيير كلمة المرور فور أول دخول):
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs">
                  <span className="bg-white px-2.5 py-1 rounded-lg border border-emerald-200 text-slate-800">
                    البريد: <strong>{newlyCreatedInfo.sender.email}</strong>
                  </span>
                  <span className="bg-white px-2.5 py-1 rounded-lg border border-emerald-200 text-slate-800">
                    كلمة المرور المؤقتة: <strong className="text-amber-700">{newlyCreatedInfo.tempPass}</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  handleCopyCredentials(
                    newlyCreatedInfo.sender.email,
                    newlyCreatedInfo.tempPass
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedPass ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedPass ? 'تم نسخ البيانات!' : 'نسخ بيانات الدخول'}</span>
              </button>

              <button
                type="button"
                onClick={() => setNewlyCreatedInfo(null)}
                className="px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Senders List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-800">قائمة المرسلين والكادر المعتمد</h4>
          <div className="flex items-center gap-3">
            {isSuperAdmin && schools.length > 1 && (
              <button
                type="button"
                onClick={() => setFilterBySelectedSchool((prev) => !prev)}
                className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
              >
                {filterBySelectedSchool ? 'عرض حسابات جميع المدارس' : 'تصفية حسب المدرسة المحددة'}
              </button>
            )}
            <button
              onClick={loadSenders}
              type="button"
              className="text-xs text-slate-500 hover:text-emerald-700 font-medium flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>تحديث القائمة</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500">جاري تحميل قائمة المرسلين...</p>
          </div>
        ) : senders.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            لا يوجد مرسلين مضافين حالياً. اضغط على "+ إضافة مرسل جديد" للبدء.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {senders.map((sender) => (
              <div
                key={sender.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-bold text-sm sm:text-base text-slate-900">
                      {sender.name}
                    </span>

                    {sender.role === 'admin' ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold">
                        {sender.is_super_admin ? 'مشرف عام (Super Admin)' : 'مشرف مدرسة (Admin)'}
                      </span>
                    ) : (
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-medium">
                        مرسل إعلانات (Sender)
                      </span>
                    )}

                    {sender.school_name && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                        <Building2 className="w-3 h-3 text-slate-500" />
                        <span>{sender.school_name}</span>
                      </span>
                    )}

                    {/* Active / Inactive Badge */}
                    {sender.is_active ? (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                        <span>نشط</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                        <span>معطل مؤقتاً</span>
                      </span>
                    )}

                    {/* Password Status Badge */}
                    {sender.must_change_password ? (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold border border-amber-300">
                        <Key className="w-3 h-3 text-amber-700" />
                        <span>كلمة مرور مؤقتة (يلزم تغييرها عند الدخول)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>كلمة مرور مفعلة</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="font-mono text-slate-700" dir="ltr">{sender.email}</span>
                    {sender.last_login && (
                      <span className="flex items-center gap-1 text-slate-400">
                        <Clock className="w-3 h-3" />
                        <span>آخر دخول: {new Date(sender.last_login).toLocaleDateString('ar-SA')}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Sender Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Status Toggle Button */}
                  {sender.id !== currentUserId && !sender.is_super_admin && (sender.role !== 'admin' || isSuperAdmin) && (
                    <button
                      onClick={() => handleToggleStatus(sender)}
                      type="button"
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                        sender.is_active
                          ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      }`}
                      title={sender.is_active ? 'تعطيل الحساب ومنع الإرسال' : 'تفعيل الحساب والسماح بالإرسال'}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{sender.is_active ? 'تعطيل' : 'تفعيل'}</span>
                    </button>
                  )}

                  {/* Transfer School Button (Super Admin only) */}
                  {isSuperAdmin && schools.length > 1 && sender.id !== currentUserId && !sender.is_super_admin && (
                    <button
                      onClick={() => {
                        setTransferringSender(sender);
                        const fallbackSchool =
                          schools.find((sch) => sch.id !== sender.school_id)?.id || schools[0]?.id || '';
                        setTargetSchoolId(sender.school_id || fallbackSchool);
                      }}
                      type="button"
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="نقل الحساب إلى مدرسة أخرى"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-blue-600" />
                      <span>نقل المدرسة</span>
                    </button>
                  )}

                  {/* Edit Name Button */}
                  <button
                    onClick={() => {
                      setEditingSender(sender);
                      setEditNameValue(sender.name);
                    }}
                    type="button"
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="تعديل اسم المرسل"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-600" />
                    <span>تعديل الاسم</span>
                  </button>

                  {/* Reset Password Button */}
                  <button
                    onClick={() => {
                      setResettingSender(sender);
                      setNewTempPass(`Tmp@${Math.floor(10000 + Math.random() * 90000)}`);
                    }}
                    type="button"
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="توليد كلمة مرور مؤقتة جديدة للمرسل"
                  >
                    <Key className="w-3.5 h-3.5 text-amber-600" />
                    <span>إعادة تعيين كلمة المرور</span>
                  </button>

                  {/* Delete Button */}
                  {sender.id !== currentUserId && !sender.is_super_admin && (sender.role !== 'admin' || isSuperAdmin) && (
                    <button
                      onClick={() => handleDelete(sender)}
                      type="button"
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="حذف الحساب"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal for adding sender */}
      <AddSenderModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        isSuperAdmin={isSuperAdmin}
        schools={schools}
        defaultSchoolId={selectedSchoolId}
        onSenderCreated={(newSender, tempPass) => {
          loadSenders();
          setNewlyCreatedInfo({ sender: newSender, tempPass });
          onSuccessNotice(`تم إنشاء حساب "${newSender.name}" بنجاح.`);
        }}
      />

      {/* Reset Password Modal */}
      {resettingSender && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                إعادة تعيين كلمة المرور المؤقتة
              </h3>
              <button
                onClick={() => setResettingSender(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmResetPassword} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                سيتم تعيين كلمة مرور مؤقتة للمرسل <strong className="text-slate-900">{resettingSender.name}</strong> ({resettingSender.email}). وسيُطلب منه تعيين كلمة مرور جديدة فور دخوله القادم.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  كلمة المرور المؤقتة الجديدة:
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={newTempPass}
                  onChange={(e) => setNewTempPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-amber-50/70 border border-amber-300 rounded-xl text-slate-900 font-mono font-bold text-sm focus:border-amber-500 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResettingSender(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isResetting}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isResetting ? 'جاري الحفظ...' : 'تأكيد وحفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit Name Modal */}
      {editingSender && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                تعديل اسم المرسل
              </h3>
              <button
                onClick={() => setEditingSender(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmUpdateName} className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                البريد الإلكتروني: <strong className="text-slate-900 font-mono" dir="ltr">{editingSender.email}</strong>
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم المرسل الكامل:
                </label>
                <input
                  type="text"
                  required
                  value={editNameValue}
                  onChange={(e) => setEditNameValue(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:border-emerald-500 focus:bg-white outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSender(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingName}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingName ? 'جاري الحفظ...' : 'حفظ التعديل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer School Modal */}
      {transferringSender && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  تحويل الحساب إلى مدرسة أخرى
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTransferringSender(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmTransferSchool} className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                <div>
                  الحساب: <strong className="text-slate-900">{transferringSender.name}</strong>
                </div>
                <div className="font-mono text-slate-500" dir="ltr">
                  {transferringSender.email}
                </div>
                {transferringSender.school_name && (
                  <div>
                    المدرسة الحالية: <strong className="text-blue-700">{transferringSender.school_name}</strong>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اختر المدرسة الجديدة:
                </label>
                <select
                  required
                  value={targetSchoolId}
                  onChange={(e) => setTargetSchoolId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:border-blue-500 focus:bg-white outline-none"
                >
                  {schools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name} ({sch.slug === 'main' ? '/' : `/s/${sch.slug}`})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  سيتم نقل صلاحية النشر لهذا الحساب فوراً إلى المدرسة المختارة وعزله عن المدرسة السابقة.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferringSender(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isTransferring || !targetSchoolId}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isTransferring ? 'جاري التحويل...' : 'تأكيد التحويل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
