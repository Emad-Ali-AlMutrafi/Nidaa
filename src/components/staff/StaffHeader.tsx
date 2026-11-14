import { useState, useEffect } from 'react';
import { School, LogOut, ExternalLink, QrCode, MessageSquare, User, Users, KeyRound, ShieldCheck } from 'lucide-react';
import { StaffUser, ConnectionStatus } from '../../types/announcement';
import { ConnectionStatusBadge } from '../parent/ConnectionStatusBadge';

interface Props {
  user: StaffUser;
  schoolName?: string;
  logoUrl?: string | null;
  connectionStatus: ConnectionStatus;
  activeTab: 'broadcast' | 'senders' | 'qr';
  onTabChange: (tab: 'broadcast' | 'senders' | 'qr') => void;
  onLogout: () => void;
  onOpenParentView: () => void;
  onOpenChangePassword: () => void;
  onNavigateAdmin?: () => void;
}

export function StaffHeader({
  user,
  schoolName = 'موقع Nidaa',
  logoUrl = null,
  connectionStatus,
  activeTab,
  onTabChange,
  onLogout,
  onOpenParentView,
  onOpenChangePassword,
  onNavigateAdmin,
}: Props) {
  const isAdmin = user.role === 'admin';
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  return (
    <header className="w-full bg-slate-900 text-white border-b border-slate-800 shadow-md sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Logo & School Title */}
          <div className="flex items-center gap-3">
            {logoUrl && !logoError ? (
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-700 flex items-center justify-center shadow-lg shrink-0 p-1 overflow-hidden">
                <img
                  src={logoUrl}
                  alt={schoolName}
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
                <School className="w-5 h-5" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-white leading-tight">
                  لوحة تحكم الانصراف
                </h1>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-950 text-emerald-300 border border-emerald-800/80 font-medium">
                  {isAdmin ? 'المشرف الإداري' : 'مرسل معتمد'}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-medium">
                {schoolName} · البث المباشر
              </p>
            </div>
          </div>

          {/* User info & Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs">
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-semibold text-slate-200">{user.name}</span>
            </div>

            <ConnectionStatusBadge status={connectionStatus} className="bg-slate-800 text-slate-200 border-slate-700" />

            {/* Admin Dashboard Quick Link */}
            {isAdmin && onNavigateAdmin && (
              <button
                onClick={onNavigateAdmin}
                type="button"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                title="الانتقال إلى لوحة المشرف الإداري (/admin)"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">لوحة الإدارة (/admin)</span>
              </button>
            )}

            {/* Change Password Button */}
            <button
              onClick={onOpenChangePassword}
              type="button"
              className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="تغيير كلمة المرور الخاصة بك"
            >
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">تغيير كلمة المرور</span>
            </button>

            {/* Quick Switch to Parent View */}
            <button
              onClick={onOpenParentView}
              type="button"
              className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="معاينة شاشة أولياء الأمور"
            >
              <ExternalLink className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">شاشة الأولياء</span>
            </button>

            {/* Logout button */}
            <button
              onClick={onLogout}
              type="button"
              className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="تسجيل الخروج من لوحة التحكم"
            >
              <LogOut className="w-4 h-4 text-rose-400" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 mt-3 pt-3 border-t border-slate-800/80">
          <button
            onClick={() => onTabChange('broadcast')}
            type="button"
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'broadcast'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>نشر الإعلانات</span>
          </button>

          {/* Admin Managed Senders Tab */}
          {isAdmin && (
            <button
              onClick={() => onTabChange('senders')}
              type="button"
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'senders'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>إدارة المرسلين</span>
            </button>
          )}

          <button
            onClick={() => onTabChange('qr')}
            type="button"
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'qr'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>رمز QR والطباعة</span>
          </button>
        </div>
      </div>
    </header>
  );
}
