import { useState, useEffect, useRef } from 'react';
import { Announcement, ConnectionStatus, SchoolInfo } from '../types/announcement';
import {
  fetchActiveAnnouncement,
  subscribeToAnnouncements,
  fetchSchoolBySlug,
  fetchSchoolInfo,
} from '../lib/api';
import { playAnnouncementChime } from '../lib/sound';
import { ParentHeader } from '../components/parent/ParentHeader';
import { AnnouncementCard } from '../components/parent/AnnouncementCard';
import { EmptyState } from '../components/parent/EmptyState';
import { ParentFooter } from '../components/parent/ParentFooter';
import { Sparkles, AlertTriangle, ArrowRight } from 'lucide-react';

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

  const prevAnnouncementIdRef = useRef<string | null>(null);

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
        setAnnouncement((prev) => {
          if (newAnnouncement && newAnnouncement.id !== prev?.id) {
            setIsNewHighlight(true);
            setTimeout(() => setIsNewHighlight(false), 3500);

            if (soundEnabled) {
              playAnnouncementChime();
            }
          }
          return newAnnouncement;
        });
      },
      (status) => {
        setConnectionStatus(status);
      },
      schoolInfo.id ?? null
    );

    return () => {
      unsubscribe();
    };
  }, [soundEnabled, schoolReady, schoolError, schoolInfo.id]);

  const handleManualRefresh = async () => {
    if (schoolError) return;
    setIsRefreshing(true);
    try {
      const active = await fetchActiveAnnouncement(schoolInfo.id ?? null);
      setAnnouncement(active);
    } catch (e) {
      console.error('Manual refresh error:', e);
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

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
        onManualRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Main Announcement Viewport */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 sm:py-10 flex flex-col justify-center">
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
