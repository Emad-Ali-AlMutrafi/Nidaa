import { useState, useEffect } from 'react';
import { loginStaff, fetchSchoolBySlug } from '../lib/api';
import { StaffUser, SchoolRecord } from '../types/announcement';
import { School, Lock, Mail, ArrowRight, ShieldCheck, AlertCircle } from 'lucide-react';

interface Props {
  onLoginSuccess: (user: StaffUser) => void;
  onNavigateParent: (slug?: string) => void;
  schoolSlug?: string;
}

export function LoginPage({ onLoginSuccess, onNavigateParent, schoolSlug }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [schoolBrand, setSchoolBrand] = useState<SchoolRecord | null>(null);

  useEffect(() => {
    const slugFromQuery =
      schoolSlug ||
      (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('school') || undefined : undefined);

    if (!slugFromQuery) return;
    let mounted = true;
    fetchSchoolBySlug(slugFromQuery)
      .then((res) => {
        if (mounted && res.school) {
          setSchoolBrand(res.school);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [schoolSlug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('الرجاء إدخال البريد الإلكتروني وكلمة المرور');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const res = await loginStaff(email, password);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setError(res.error || 'تعذر تسجيل الدخول، تحقق من البيانات المدخلة');
      }
    } catch {
      setError('حدث خطأ في الاتصال بالخادم، يرجى المحاولة لاحقاً');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 selection:bg-emerald-500 selection:text-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Back to Parent link */}
        <button
          onClick={() => onNavigateParent(schoolBrand?.slug)}
          type="button"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-400 transition-colors mb-6 cursor-pointer"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة لشاشة أولياء الأمور</span>
        </button>

        {/* Branding */}
        <div className="text-center">
          {schoolBrand?.logo_url ? (
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-700 flex items-center justify-center mx-auto shadow-xl mb-4 p-1.5 overflow-hidden">
              <img
                src={schoolBrand.logo_url}
                alt={schoolBrand.name}
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center mx-auto shadow-xl shadow-emerald-500/20 mb-4">
              <School className="w-7 h-7" />
            </div>
          )}
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            لوحة تحكم كادر المدرسة
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-slate-400">
            {schoolBrand ? schoolBrand.name : 'موقع Nidaa'} · نظام إعلانات الانصراف المباشر
          </p>
        </div>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-md">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-950/60 border border-rose-800/80 text-rose-300 text-xs sm:text-sm flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                البريد الإلكتروني للكادر:
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@school.edu"
                  className="w-full pr-10 pl-3 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                كلمة المرور:
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-3 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isSubmitting ? 'جاري التحقق...' : 'تسجيل الدخول للوحة التحكم'}</span>
            </button>
          </form>

          {/* Security policy note */}
          <div className="mt-5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60 text-center text-[11px] text-slate-400">
            🔒 حسابات المشرفين والمرسلين مُدارة بالكامل من قِبل إدارة المدرسة، ولا يوجد تسجيل ذاتي (Self Sign-up).
          </div>
        </div>
      </div>
    </div>
  );
}
