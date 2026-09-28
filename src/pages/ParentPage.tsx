import { useState, useEffect, useRef } from 'react';
import { Announcement, ConnectionStatus } from '../types/announcement';
import { fetchActiveAnnouncement, subscribeToAnnouncements } from '../lib/api';
import { playAnnouncementChime } from '../lib/sound';
import { ParentHeader } from '../components/parent/ParentHeader';
import { AnnouncementCard } from '../components/parent/AnnouncementCard';
import { EmptyState } from '../components/parent/EmptyState';
import { ParentFooter } from '../components/parent/ParentFooter';
import { ShieldCheck, Sparkles, RefreshCw } from 'lucide-react';

interface Props {
  onNavigateStaff: () => void;
}

export function ParentPage({ onNavigateStaff }: Props) {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isNewHighlight, setIsNewHighlight] = useState(false);

  const prevAnnouncementIdRef = useRef<string | null>(null);

  // 1. Initial page load: fetch current active announcement
  useEffect(() => {
    let mounted = true;

    async function loadInitial() {
      try {
        const active = await fetchActiveAnnouncement();
        if (mounted) {
          setAnnouncement(active);
          prevAnnouncementIdRef.current = active?.id || null;
        }
      } catch (err) {
        console.error('Failed to load initial active announcement:', err);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    loadInitial();

    return () => {
      mounted = false;
    };
  }, []);

  // 2. Real-time subscription (Supabase Realtime or SSE)
  useEffect(() => {
    const unsubscribe = subscribeToAnnouncements(
      (newAnnouncement) => {
        setAnnouncement((prev) => {
          // If this is a new or updated announcement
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
      }
    );

    return () => {
      unsubscribe();
    };
  }, [soundEnabled]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const active = await fetchActiveAnnouncement();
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
        schoolName="مدرسة الأندلس الأهلية"
        connectionStatus={connectionStatus}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(!soundEnabled)}
        onManualRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Main Announcement Viewport */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 sm:py-10 flex flex-col justify-center">
        {isLoading ? (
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
          <EmptyState />
        )}
      </main>

      {/* Footer */}
      <ParentFooter onNavigateStaff={onNavigateStaff} />
    </div>
  );
}
