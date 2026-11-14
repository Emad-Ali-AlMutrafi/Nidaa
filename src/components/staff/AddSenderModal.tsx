import { useState, useEffect } from 'react';
import { createSender } from '../../lib/api';
import { SenderAccount, SchoolRecord } from '../../types/announcement';
import { UserPlus, X, RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSenderCreated: (sender: SenderAccount, tempPasswordUsed: string) => void;
  isSuperAdmin?: boolean;
  schools?: SchoolRecord[];
  defaultSchoolId?: string | null;
}

export function AddSenderModal({
  isOpen,
  onClose,
  onSenderCreated,
  isSuperAdmin = false,
  schools = [],
  defaultSchoolId = null,
}: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateRandomTempPassword());
  const [isActive, setIsActive] = useState<boolean>(true);
  const [role, setRole] = useState<'sender' | 'admin'>('sender');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(defaultSchoolId || '');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (defaultSchoolId) {
      setSelectedSchoolId(defaultSchoolId);
    } else if (schools.length > 0 && !selectedSchoolId) {
      setSelectedSchoolId(schools[0].id);
    }
  }, [defaultSchoolId, schools, isOpen]);

  function generateRandomTempPassword(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let res = 'Tmp@';
    for (let i = 0; i < 5; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res;
  }

  if (!isOpen) return null;

  const handleRegeneratePassword = () => {
    setTempPassword(generateRandomTempPassword());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPass = tempPassword.trim();

    if (!trimmedName) {
      setError('الرجاء إدخال اسم المرسل');
      return;
    }

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('الرجاء إدخال بريد إلكتروني صحيح');
      return;
    }

    if (!trimmedPass || trimmedPass.length < 6) {
      setError('كلمة المرور المؤقتة يجب ألا تقل عن 6 خانات');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await createSender({
        name: trimmedName,
        email: trimmedEmail,
        temp_password: trimmedPass,
        is_active: isActive,
        role: isSuperAdmin ? role : 'sender',
        school_id: selectedSchoolId || defaultSchoolId || undefined,
      });

      if (res.success && res.sender) {
        onSenderCreated(res.sender, trimmedPass);
        setName('');
        setEmail('');
        setTempPassword(generateRandomTempPassword());
        setIsActive(true);
        setRole('sender');
        onClose();
      } else {
        setError(res.error || 'تعذر إنشاء الحساب');
      }
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم لإنشاء الحساب');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">إضافة مرسل جديد</h3>
              <p className="text-xs text-slate-500">حساب كادر مدرسي مصرح له بنشر الإعلانات</p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={isSubmitting}
            type="button"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* اسم المرسل */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              اسم المرسل:
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: أ. نايف الشمري (مسؤول البوابة 2)"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 text-sm focus:border-emerald-500 focus:bg-white focus:ring-1 focus:ring-emerald-500 outline-none transition-all"
            />
          </div>

          {/* البريد الإلكتروني */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              البريد الإلكتروني:
            </label>
            <input
              type="email"
              dir="ltr"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@school.edu"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 text-sm focus:border-emerald-500 focus:bg-white focus:ring-1 focus:ring-emerald-500 outline-none transition-all font-mono"
            />
          </div>

          {/* كلمة المرور المؤقتة */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-slate-700">
                كلمة المرور المؤقتة:
              </label>
              <button
                type="button"
                onClick={handleRegeneratePassword}
                className="text-[11px] text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>توليد تلقائي</span>
              </button>
            </div>
            <input
              type="text"
              dir="ltr"
              required
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="Tmp@12345"
              className="w-full px-3.5 py-2.5 bg-amber-50/60 border border-amber-300 rounded-xl text-slate-900 placeholder:text-slate-400 text-sm focus:border-amber-500 focus:bg-white focus:ring-1 focus:ring-amber-500 outline-none transition-all font-mono font-bold"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              ⚡ سيُلزم المرسل بتغيير هذه الكلمة فور تسجيل دخوله الأول قبل السماح له بالوصول لصفحة الإرسال.
            </p>
          </div>

          {/* المدرسة والصلاحية (للمشرف العام فقط) */}
          {isSuperAdmin && schools.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  المدرسة التابعة لها:
                </label>
                <select
                  value={selectedSchoolId}
                  onChange={(e) => setSelectedSchoolId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-900 focus:border-blue-500 outline-none"
                >
                  {schools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  نوع الصلاحية:
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'sender' | 'admin')}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-900 focus:border-blue-500 outline-none"
                >
                  <option value="sender">مرسل إعلانات (Sender)</option>
                  <option value="admin">مشرف مدرسة (Admin)</option>
                </select>
              </div>
            </div>
          )}

          {/* الحالة */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              الحالة:
            </label>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer text-xs sm:text-sm font-semibold text-slate-800">
                <input
                  type="radio"
                  name="sender-status"
                  checked={isActive === true}
                  onChange={() => setIsActive(true)}
                  className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>نشط (مسموح له بالدخول والنشر)</span>
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs sm:text-sm font-semibold text-slate-800">
                <input
                  type="radio"
                  name="sender-status"
                  checked={isActive === false}
                  onChange={() => setIsActive(false)}
                  className="w-4 h-4 text-slate-500 focus:ring-slate-500"
                />
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                  <span>غير نشط (معطل مؤقتاً)</span>
                </span>
              </label>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              onClick={onClose}
              disabled={isSubmitting}
              type="button"
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-600/20 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isSubmitting ? 'جاري إنشاء الحساب...' : 'إنشاء الحساب'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
