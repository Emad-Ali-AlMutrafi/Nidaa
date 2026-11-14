import { useState, useEffect } from 'react';
import { School, Volume2, VolumeX, RotateCw, Bell, BellRing, BellOff } from 'lucide-react';
import { ConnectionStatus } from '../../types/announcement';
import { NotificationPermissionState } from '../../lib/notifications';
import { ConnectionStatusBadge } from './ConnectionStatusBadge';

interface Props {
  schoolName?: string;
  subTitle?: string;
  logoUrl?: string | null;
  connectionStatus: ConnectionStatus;
  soundEnabled: boolean;
  onToggleSound: () => void;
  notificationsEnabled?: boolean;
  notificationPermission?: NotificationPermissionState;
  onToggleNotifications?: () => void;
  onManualRefresh: () => void;
  isRefreshing?: boolean;
}

export function ParentHeader({
  schoolName = 'موقع Nidaa',
  subTitle = 'نظام متابعة انصراف الطلاب',
  logoUrl = null,
  connectionStatus,
  soundEnabled,
  onToggleSound,
  notificationsEnabled = false,
  notificationPermission = 'default',
  onToggleNotifications,
  onManualRefresh,
  isRefreshing = false,
}: Props) {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  const isNotifActive = notificationsEnabled && notificationPermission === 'granted';
  const isNotifDenied = notificationPermission === 'denied';

  return (
    <header className="w-full bg-white border-b border-slate-200/80 shadow-xs sticky top-0 z-20">
      <div className="max-w-2xl mx-auto px-4 py-3 sm:py-3.5 flex items-center justify-between gap-3">
        {/* School Branding */}
        <div className="flex items-center gap-3 min-w-0">
          {logoUrl && !logoError ? (
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-xs overflow-hidden shrink-0 p-1">
              <img
                src={logoUrl}
                alt={`شعار ${schoolName}`}
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
          ) : (
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-800 text-white flex items-center justify-center shadow-md shadow-emerald-700/20 shrink-0">
              <School className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight truncate">
              {schoolName}
            </h1>
            <p className="text-xs text-slate-500 font-medium leading-none mt-1 truncate">
              {subTitle}
            </p>
          </div>
        </div>

        {/* Status & Quick Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <ConnectionStatusBadge status={connectionStatus} />

          {/* Browser Push Notification Toggle */}
          {notificationPermission !== 'unsupported' && onToggleNotifications && (
            <button
              onClick={onToggleNotifications}
              type="button"
              className={`relative p-2 rounded-lg text-xs font-medium border transition-colors flex items-center justify-center cursor-pointer ${
                isNotifActive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : isNotifDenied
                  ? 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
              title={
                isNotifActive
                  ? 'تم تفعيل تنبيهات المتصفح لهذه المدرسة (اضغط للإيقاف)'
                  : isNotifDenied
                  ? 'تنبيهات المتصفح محظورة من إعدادات المتصفح'
                  : 'تفعيل تنبيهات المتصفح عند صدور إعلان جديد'
              }
              aria-label="تبديل تنبيهات المتصفح"
            >
              {isNotifActive ? (
                <>
                  <BellRing className="w-4 h-4 text-emerald-600" />
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                </>
              ) : isNotifDenied ? (
                <BellOff className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </button>
          )}

          {/* Sound Notification Chime Toggle */}
          <button
            onClick={onToggleSound}
            type="button"
            className={`p-2 rounded-lg text-xs font-medium border transition-colors flex items-center justify-center cursor-pointer ${
              soundEnabled
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
            }`}
            title={soundEnabled ? 'تم تفعيل التنبيه الصوتي عند التحديث' : 'التنبيه الصوتي معطل'}
            aria-label="تبديل التنبيه الصوتي"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

          {/* Manual sync / refresh */}
          <button
            onClick={onManualRefresh}
            type="button"
            className="p-2 rounded-lg text-slate-600 bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
            title="تحديث البيانات يدوياً"
            aria-label="تحديث يدوي"
          >
            <RotateCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
        </div>
      </div>
    </header>
  );
}
