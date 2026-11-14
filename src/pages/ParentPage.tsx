import { useState, useEffect, useRef } from 'react';
import { Announcement, ConnectionStatus, SchoolInfo } from '../types/announcement';
import {
  fetchActiveAnnouncement,
  subscribeToAnnouncements,
  fetchSchoolBySlug,
  fetchSchoolInfo,
} from '../lib/api';
import { playAnnouncementChime } from '../lib/sound';
import {
  NotificationPermissionState,
  getNotificationPermissionState,
  getStoredNotificationPref,
  setStoredNotificationPref,
  getNotificationBannerDismissed,
  setNotificationBannerDismissed,
  registerNotificationServiceWorker,
  requestBrowserNotificationPermission,
  sendSchoolAnnouncementNotification,
  sendNotificationEnabledConfirmation,
} from '../lib/notifications';
import { ParentHeader } from '../components/parent/ParentHeader';
import { AnnouncementCard } from '../components/parent/AnnouncementCard';
import { EmptyState } from '../components/parent/EmptyState';
import { ParentFooter } from '../components/parent/ParentFooter';
import { Sparkles, AlertTriangle, ArrowRight, BellRing, BellOff, X } from 'lucide-react';

interface Props {
  onNavigateStaff: () => void;
  schoolSlug?: string;
  onNavigateHome?: () => void;
}

const DEFAULT_SCHOOL_INFO: SchoolInfo = {
  name: 'موقع Nidaa',
  subTitle: 'نظام متابعة انصراف الطلاب',
  logoUrl: null,
  gates: [],
};

export function ParentPage({ onNavigateStaff, schoolSlug, onNavigateHome }: Props) {
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo>(DEFAULT_SCHOOL_INFO);
  const [schoolReady, setSchoolReady] = useState(false);
  const [schoolError, setSchoolError] = useState<string | null>(null);

  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isNewHighlight, setIsNewHighlight] = useState(false);

  const schoolKey = (schoolSlug || schoolInfo.slug || 'main').toLowerCase();
  const schoolUrl = schoolSlug ? `/s/${schoolSlug}` : '/';

  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermissionState());
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    const perm = getNotificationPermissionState();
    return perm === 'granted' && getStoredNotificationPref((schoolSlug || 'main').toLowerCase());
  });
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() =>
    getNotificationBannerDismissed((schoolSlug || 'main').toLowerCase())
  );
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);

  const prevAnnouncementIdRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const notificationsEnabledRef = useRef(notificationsEnabled);
  const notificationPermissionRef = useRef(notificationPermission);
  const schoolInfoRef = useRef(schoolInfo);
  const schoolUrlRef = useRef(schoolUrl);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    notificationsEnabledRef.current = notificationsEnabled;
  }, [notificationsEnabled]);

  useEffect(() => {
    notificationPermissionRef.current = notificationPermission;
  }, [notificationPermission]);

  useEffect(() => {
    schoolInfoRef.current = schoolInfo;
  }, [schoolInfo]);

  useEffect(() => {
    schoolUrlRef.current = schoolUrl;
  }, [schoolUrl]);

  // Register lightweight service worker for reliable desktop & mobile browser notifications
  useEffect(() => {
    void registerNotificationServiceWorker();
  }, []);

  // Sync per-school notification preferences & browser permission when school changes or window regains focus
  useEffect(() => {
    const syncNotificationState = () => {
      const perm = getNotificationPermissionState();
      setNotificationPermission(perm);
      setNotificationsEnabled(perm === 'granted' && getStoredNotificationPref(schoolKey));
      setBannerDismissed(getNotificationBannerDismissed(schoolKey));
      if (perm === 'granted') {
        setPermissionNotice(null);
      }
    };

    syncNotificationState();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNotificationState();
      }
    };

    window.addEventListener('focus', syncNotificationState);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', syncNotificationState);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [schoolKey]);

  // 1. Resolve school context (by /s/:slug or default '/' main school) and load initial announcement
  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    setSchoolReady(false);
    setSchoolError(null);
    setAnnouncement(null);

    async function loadSchoolAndAnnouncement() {
      try {
        let resolvedSchool: SchoolInfo = DEFAULT_SCHOOL_INFO;

        if (schoolSlug) {
          const res = await fetchSchoolBySlug(schoolSlug);
          if (!mounted) return;

          if (!res.school) {
            if (schoolSlug.toLowerCase() === 'main') {
              resolvedSchool = await fetchSchoolInfo();
            } else {
              setSchoolError(res.error || 'لم يتم العثور على صفحة هذه المدرسة أو تم تعطيلها');
              setIsLoading(false);
              return;
            }
          } else {
            resolvedSchool = {
              id: res.school.id,
              slug: res.school.slug,
              name: res.school.name,
              subTitle: res.school.sub_title,
              logoUrl: res.school.logo_url || null,
              gates: res.school.gates || [],
            };
          }
        } else {
          resolvedSchool = await fetchSchoolInfo();
        }

        if (!mounted) return;
        setSchoolInfo(resolvedSchool);
        setSchoolReady(true);
        document.title = `${resolvedSchool.name} - نظام متابعة انصراف الطلاب`;

        const active = await fetchActiveAnnouncement(resolvedSchool.id ?? null);
        if (mounted) {
          setAnnouncement(active);
          prevAnnouncementIdRef.current = active?.id || null;
        }
      } catch (err) {
        console.error('Failed to load school/announcement:', err);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    loadSchoolAndAnnouncement();

    return () => {
      mounted = false;
    };
  }, [schoolSlug]);

  // 2. Real-time subscription scoped to resolved school
  useEffect(() => {
    if (!schoolReady || schoolError) return;

    const unsubscribe = subscribeToAnnouncements(
      (newAnnouncement) => {
        const isGenuinelyNew = Boolean(
          newAnnouncement &&
            newAnnouncement.is_active &&
            newAnnouncement.id !== prevAnnouncementIdRef.current
        );

        prevAnnouncementIdRef.current = newAnnouncement?.id || null;
        setAnnouncement(newAnnouncement);

        if (isGenuinelyNew && newAnnouncement) {
          setIsNewHighlight(true);
          setTimeout(() => setIsNewHighlight(false), 3500);

          if (soundEnabledRef.current) {
            playAnnouncementChime();
          }

          if (
            notificationsEnabledRef.current &&
            notificationPermissionRef.current === 'granted'
          ) {
            const currentSchool = schoolInfoRef.current;
            void sendSchoolAnnouncementNotification({
              announcement: newAnnouncement,
              schoolName: currentSchool.name,
              schoolLogoUrl: currentSchool.logoUrl,
              schoolUrl: schoolUrlRef.current,
            });
          }
        }
      },
      (status) => {
        setConnectionStatus(status);
      },
      schoolInfo.id ?? null
    );

    return () => {
      unsubscribe();
    };
  }, [schoolReady, schoolError, schoolInfo.id]);

  const handleManualRefresh = async () => {
    if (schoolError) return;
    setIsRefreshing(true);
    try {
      const active = await fetchActiveAnnouncement(schoolInfo.id ?? null);
      prevAnnouncementIdRef.current = active?.id || null;
      setAnnouncement(active);
    } catch (e) {
      console.error('Manual refresh error:', e);
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleToggleNotifications = async () => {
    if (notificationPermission === 'unsupported' || isRequestingPermission) return;

    // Currently active -> disable for this school
    if (notificationsEnabled && notificationPermission === 'granted') {
      setNotificationsEnabled(false);
      setStoredNotificationPref(schoolKey, false);
      setPermissionNotice(null);
      return;
    }

    // Explicitly denied in browser settings
    if (notificationPermission === 'denied') {
      setPermissionNotice(
        'تم حظر الإشعارات في المتصفح. يرجى السماح بالإشعارات لهذا الموقع من إعدادات المتصفح (أيقونة القفل بجانب الرابط) ثم إعادة المحاولة.'
      );
      return;
    }

    setIsRequestingPermission(true);
    setPermissionNotice(null);
    try {
      const result = await requestBrowserNotificationPermission();
      setNotificationPermission(result.permission);

      if (result.granted) {
        setNotificationsEnabled(true);
        setStoredNotificationPref(schoolKey, true);
        setBannerDismissed(true);
        setNotificationBannerDismissed(schoolKey, true);
        void sendNotificationEnabledConfirmation(schoolInfo.name, schoolInfo.logoUrl, schoolUrl);
      } else {
        setNotificationsEnabled(false);
        setStoredNotificationPref(schoolKey, false);
        if (result.blockedByContext) {
          setPermissionNotice(
            'متصفحك منع طلب الإشعارات داخل نافذة المعاينة المدمجة. افتح رابط المدرسة في علامة تبويب مستقلة لتفعيل الإشعارات.'
          );
        } else if (result.permission === 'denied') {
          setPermissionNotice(
            'لم يتم السماح بالإشعارات. يمكنك تفعيلها لاحقاً من إعدادات الموقع في المتصفح (أيقونة القفل بجانب شريط العنوان).'
          );
        }
      }
    } finally {
      setIsRequestingPermission(false);
    }
  };

  const handleDismissBanner = () => {
    setBannerDismissed(true);
    setNotificationBannerDismissed(schoolKey, true);
  };

  const showOptInBanner =
    !isLoading &&
    !schoolError &&
    notificationPermission !== 'unsupported' &&
    notificationPermission !== 'denied' &&
    !(notificationsEnabled && notificationPermission === 'granted') &&
    !bannerDismissed;

  return (
    <div className="min-h-screen flex flex-col bg-radial from-slate-50 to-slate-100/90 text-slate-900 selection:bg-emerald-100">
      {/* School Header */}
      <ParentHeader
        schoolName={schoolInfo.name}
        subTitle={schoolInfo.subTitle}
        logoUrl={schoolInfo.logoUrl}
        connectionStatus={connectionStatus}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(!soundEnabled)}
        notificationsEnabled={notificationsEnabled}
        notificationPermission={notificationPermission}
        onToggleNotifications={handleToggleNotifications}
        onManualRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Main Announcement Viewport */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 sm:py-10 flex flex-col justify-center gap-4">
        {/* Blocked/Denied Permission Notice */}
        {permissionNotice && !schoolError && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 sm:p-4 flex items-start justify-between gap-3 text-xs sm:text-sm text-amber-950 shadow-2xs">
            <div className="flex items-start gap-2.5">
              <BellOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{permissionNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setPermissionNotice(null)}
              className="text-amber-600 hover:text-amber-800 p-1 rounded-lg hover:bg-amber-100 transition-colors shrink-0 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Friendly Browser Notifications Opt-In Banner */}
        {showOptInBanner && (
          <div className="bg-white border border-emerald-200/90 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  تنبيهات المتصفح الفورية
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  فعّل الإشعارات لتصلك تنبيهات انصراف {schoolInfo.name} فوراً حتى أثناء تصفح تبويب آخر.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={handleToggleNotifications}
                disabled={isRequestingPermission}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {isRequestingPermission ? 'جاري التفعيل...' : 'تفعيل التنبيهات'}
              </button>
              <button
                type="button"
                onClick={handleDismissBanner}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                title="إخفاء"
                aria-label="إخفاء رسالة تفعيل التنبيهات"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {schoolError ? (
          <div className="w-full bg-white rounded-2xl border border-rose-200 shadow-md p-8 sm:p-10 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">
              صفحة المدرسة غير متاحة
            </h2>
            <p className="text-sm text-slate-600 mb-6">{schoolError}</p>
            {onNavigateHome && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة إلى الصفحة الرئيسية</span>
              </button>
            )}
          </div>
        ) : isLoading ? (
          <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-md p-8 sm:p-12 text-center animate-pulse">
            <div className="w-12 h-12 bg-slate-200 rounded-full mx-auto mb-4" />
            <div className="h-6 bg-slate-200 rounded-md w-3/4 mx-auto mb-3" />
            <div className="h-4 bg-slate-100 rounded-md w-1/2 mx-auto" />
            <p className="text-xs text-slate-400 mt-6">جاري تحميل آخر تحديث...</p>
          </div>
        ) : announcement && announcement.is_active ? (
          <div className="space-y-4">
            <AnnouncementCard announcement={announcement} isNew={isNewHighlight} />

            {/* Parent friendly instructions */}
            <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-xl p-3.5 flex items-center gap-2.5 text-xs text-emerald-950 font-medium shadow-2xs">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                تُحدّث هذه الصفحة تلقائياً فور إرسال الكادر المدرسي أي تنبيه جديد، لا داعي لإعادة تحميل الصفحة.
              </span>
            </div>
          </div>
        ) : (
          <EmptyState schoolName={schoolInfo.name} />
        )}
      </main>

      {/* Footer */}
      <ParentFooter onNavigateStaff={onNavigateStaff} schoolName={schoolInfo.name} />
    </div>
  );
}
