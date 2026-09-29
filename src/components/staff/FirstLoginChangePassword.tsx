import { useState } from 'react';
import { changePassword } from '../../lib/api';
import { StaffUser } from '../../types/announcement';
import { KeyRound, Lock, ShieldAlert, CheckCircle2, ArrowRight, Eye, EyeOff, AlertCircle } from 'lucide-react';

interface Props {
  user: StaffUser;
  onSuccess: (updatedUser: StaffUser) => void;
  onLogout: () => void;
}

export function FirstLoginChangePassword({ user, onSuccess, onLogout }: Props) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedCurrent = currentPassword.trim();
    const trimmedNew = newPassword.trim();
    const trimmedConfirm = confirmPassword.trim();

    if (!trimmedCurrent) {
      setError('الرجاء إدخال كلمة المرور الحالية (المؤقتة)');
      return;
    }

    if (!trimmedNew || trimmedNew.length < 6) {
      setError('كلمة المرور الجديدة يجب أن تتكون من 6 خانات على الأقل');
      return;
    }

    if (trimmedNew !== trimmedConfirm) {
      setError('كلمة المرور الجديدة وتأكيدها غير متطابقين');
      return;
    }

    if (trimmedCurrent === trimmedNew) {
      setError('يجب اختيار كلمة مرور جديدة تختلف عن كلمة المرور المؤقتة');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await changePassword(trimmedCurrent, trimmedNew, user.email);
      if (res.success) {
        const updated: StaffUser = {
          ...user,
          ...(res.user || {}),
          must_change_password: false,
        };
        if (typeof window !== 'undefined') {
          if (user.id) {
            localStorage.setItem(`dismissal_pwd_completed_${user.id}`, 'true');
            sessionStorage.setItem(`dismissal_pwd_completed_${user.id}`, 'true');
          }
          if (user.email) {
            localStorage.setItem(`dismissal_pwd_completed_${user.email.toLowerCase()}`, 'true');
            sessionStorage.setItem(`dismissal_pwd_completed_${user.email.toLowerCase()}`, 'true');
          }
        }
        onSuccess(updated);
      } else {
        setError(res.error || 'تعذر تغيير كلمة المرور، يرجى التأكد من كلمة المرور الحالية');
      }
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم، يرجى المحاولة لاحقاً');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 selection:bg-emerald-500 selection:text-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Top Warning Banner */}
        <div className="text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border-2 border-amber-500/40 text-amber-400 flex items-center justify-center mx-auto shadow-xl shadow-amber-500/10 mb-4 animate-pulse">
            <KeyRound className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            يجب تغيير كلمة المرور قبل المتابعة
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm mx-auto">
            مرحباً بك <strong className="text-slate-200">{user.name}</strong>. تم تسجيل الدخول بكلمة مرور مؤقتة أُنشئت من قِبل إدارة المدرسة، ولحماية أمان النظام يجب تعيين كلمة مرور دائمة وخاصة بك للمتابعة.
          </p>
        </div>

        <div className="bg-slate-800/95 border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-950/70 border border-rose-800/90 text-rose-300 text-xs sm:text-sm flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Current (Temporary) Password */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                كلمة المرور الحالية (المؤقتة):
              </label>
              <div className="relative">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  dir="ltr"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="كلمة المرور المؤقتة التي استلمتها"
                  className="w-full pr-4 pl-10 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 text-sm focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent(!showCurrent)}
                  className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* New Password */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                كلمة المرور الجديدة:
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  dir="ltr"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="6 خانات على الأقل"
                  className="w-full pr-4 pl-10 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm New Password */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                تأكيد كلمة المرور الجديدة:
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  dir="ltr"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="أعد إدخال كلمة المرور الجديدة"
                  className="w-full pr-4 pl-10 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2 space-y-2.5">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSubmitting ? 'جاري حفظ كلمة المرور...' : 'حفظ كلمة المرور والدخول إلى لوحة الانصراف'}</span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2 px-3 text-xs text-slate-400 hover:text-rose-400 transition-colors text-center cursor-pointer"
              >
                إلغاء وتسجيل الخروج
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
