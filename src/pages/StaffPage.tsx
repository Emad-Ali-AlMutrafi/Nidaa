import { useState, useEffect } from 'react';
import {
  Announcement,
  AnnouncementType,
  ConnectionStatus,
  QuickAnnouncementItem,
  SchoolInfo,
  StaffUser,
} from '../types/announcement';
import {
  fetchActiveAnnouncement,
  fetchAnnouncementHistory,
  publishAnnouncement,
  endActiveAnnouncement,
  subscribeToAnnouncements,
  clearStaffSession,
  fetchSchoolInfo,
} from '../lib/api';
import { StaffHeader } from '../components/staff/StaffHeader';
import { CurrentAnnouncementCard } from '../components/staff/CurrentAnnouncementCard';
import { QuickAnnouncements } from '../components/staff/QuickAnnouncements';
import { AnnouncementComposer } from '../components/staff/AnnouncementComposer';
import { PublishConfirmModal } from '../components/staff/PublishConfirmModal';
import { AnnouncementHistory } from '../components/staff/AnnouncementHistory';
import { QrCodeSection } from '../components/staff/QrCodeSection';
import { ManageSenders } from '../components/staff/ManageSenders';
import { ChangePasswordModal } from '../components/staff/ChangePasswordModal';
import { CheckCircle2, AlertCircle } from 'lucide-react';

interface Props {
  user: StaffUser;
  onLogout: () => void;
  onOpenParentView: (slug?: string) => void;
  onNavigateAdmin?: () => void;
}

const DEFAULT_SCHOOL_INFO: SchoolInfo = {
  name: 'موقع Nidaa',
  subTitle: 'نظام متابعة انصراف الطلاب المباشر',
  logoUrl: null,
  gates: [
    'البوابة الرئيسية',
    'البوابة رقم 2 (الساحة الشرقية)',
    'بوابة الروضة والصفوف المبكرة',
    'بوابة مسار الحافلات',
  ],
};

export function StaffPage({ user, onLogout, onOpenParentView, onNavigateAdmin }: Props) {
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo>(DEFAULT_SCHOOL_INFO);
  const [schoolReady, setSchoolReady] = useState(false);

  const [activeAnnouncement, setActiveAnnouncement] = useState<Announcement | null>(null);
  const [history, setHistory] = useState<Announcement[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [activeTab, setActiveTab] = useState<'broadcast' | 'senders' | 'qr'>('broadcast');

  // Change Password Modal state
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  // Composer draft state
  const [draftMessage, setDraftMessage] = useState('');
  const [draftType, setDraftType] = useState<AnnouncementType>('START');
  const [draftGate, setDraftGate] = useState<string | null>(null);
  const [selectedQuickId, setSelectedQuickId] = useState<string | null>(null);

  // Modal & operation states
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  // Feedback notifications
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const effectiveSchoolId = schoolInfo.id ?? user.school_id ?? null;

  // 1. Initial data load (school info + active announcement + history)
  useEffect(() => {
    let mounted = true;

    async function loadData() {
      try {
        const info = await fetchSchoolInfo({ schoolId: user.school_id ?? null });
        if (!mounted) return;
        setSchoolInfo(info);
        setSchoolReady(true);

        const targetSchoolId = info.id ?? user.school_id ?? null;
        const [active, hist] = await Promise.all([
          fetchActiveAnnouncement(targetSchoolId),
          fetchAnnouncementHistory(targetSchoolId),
        ]);
        if (mounted) {
          setActiveAnnouncement(active);
          setHistory(hist);
        }
      } catch (err) {
        console.error('Error loading staff dashboard data:', err);
      } finally {
        if (mounted) {
          setIsLoadingHistory(false);
        }
      }
    }

    loadData();

    return () => {
      mounted = false;
    };
  }, [user.school_id]);

  // 2. Real-time sync for staff scoped by school
  useEffect(() => {
    if (!schoolReady) return;

    const unsubscribe = subscribeToAnnouncements(
      (updatedAnnouncement) => {
        setActiveAnnouncement(updatedAnnouncement);
        fetchAnnouncementHistory(effectiveSchoolId).then((h) => setHistory(h)).catch(() => {});
      },
      (status) => {
        setConnectionStatus(status);
      },
      effectiveSchoolId
    );

    return () => {
      unsubscribe();
    };
  }, [schoolReady, effectiveSchoolId]);

  // Handlers
  const handleSelectQuick = (item: QuickAnnouncementItem) => {
    setSelectedQuickId(item.id);
    setDraftMessage(item.message);
    setDraftType(item.type);
  };

  const handleOpenPreviewModal = (message: string, type: AnnouncementType, gateName: string | null) => {
    setDraftMessage(message);
    setDraftType(type);
    setDraftGate(gateName);
    setIsConfirmModalOpen(true);
  };

  const handleConfirmPublish = async () => {
    setIsPublishing(true);
    try {
      const res = await publishAnnouncement(draftMessage, draftType, draftGate, effectiveSchoolId);
      if (res.success && res.announcement) {
        setActiveAnnouncement(res.announcement);
        setIsConfirmModalOpen(false);
        setDraftMessage('');
        setSelectedQuickId(null);
        showFeedback('success', 'تم نشر الإعلان بنجاح ووصل لجميع أولياء الأمور');
        const updatedHistory = await fetchAnnouncementHistory(effectiveSchoolId);
        setHistory(updatedHistory);
      } else {
        showFeedback('error', res.error || 'تعذر نشر الإعلان، يرجى المحاولة ثانية');
      }
    } catch {
      showFeedback('error', 'حدث خطأ غير متوقع أثناء نشر الإعلان');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleEndAnnouncement = async () => {
    setIsEnding(true);
    try {
      const res = await endActiveAnnouncement(effectiveSchoolId);
      if (res.success) {
        setActiveAnnouncement(null);
        showFeedback('success', 'تم إنهاء حالة الانصراف الحالية بنجاح');
        const updatedHistory = await fetchAnnouncementHistory(effectiveSchoolId);
        setHistory(updatedHistory);
      } else {
        showFeedback('error', res.error || 'تعذر إنهاء حالة الانصراف');
      }
    } catch {
      showFeedback('error', 'حدث خطأ في الاتصال بالخادم لإنهاء الحالة');
    } finally {
      setIsEnding(false);
    }
  };

  const handleReuseHistory = (item: Announcement) => {
    setDraftMessage(item.message);
    setDraftType(item.type);
    setDraftGate(item.gate_name || null);
    setSelectedQuickId(null);
    setActiveTab('broadcast');
    window.scrollTo({ top: 300, behavior: 'smooth' });
    showFeedback('success', 'تم تحميل نص الإعلان في مسودة النشر للتعديل');
  };

  const parentPath = schoolInfo.slug && schoolInfo.slug !== 'main' ? `/s/${schoolInfo.slug}` : '/';
  const parentUrl = typeof window !== 'undefined' ? `${window.location.origin}${parentPath}` : parentPath;

  return (
    <div className="min-h-screen bg-slate-100/90 text-slate-900 pb-16 selection:bg-emerald-100">
      {/* Header */}
      <StaffHeader
        user={user}
        schoolName={schoolInfo.name}
        logoUrl={schoolInfo.logoUrl}
        connectionStatus={connectionStatus}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLogout={() => {
          clearStaffSession();
          onLogout();
        }}
        onOpenParentView={() => onOpenParentView(schoolInfo.slug)}
        onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        onNavigateAdmin={onNavigateAdmin}
      />

      {/* Floating Feedback Alert */}
      {feedback && (
        <div className="max-w-5xl mx-auto px-4 mt-4 animate-in fade-in duration-200">
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 shadow-md ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                : 'bg-rose-50 text-rose-900 border-rose-300'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
              <span className="text-xs sm:text-sm font-bold">{feedback.message}</span>
            </div>
            <button
              onClick={() => setFeedback(null)}
              className="text-xs font-bold px-2 py-1 rounded-md hover:bg-black/5 cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {activeTab === 'broadcast' && (
          <>
            {/* 1. Current Active Announcement */}
            <CurrentAnnouncementCard
              announcement={activeAnnouncement}
              onEndAnnouncement={handleEndAnnouncement}
              isEnding={isEnding}
            />

            {/* 2. Quick Announcement Buttons */}
            <QuickAnnouncements
              onSelectQuick={handleSelectQuick}
              selectedId={selectedQuickId}
              schoolId={effectiveSchoolId}
              onSuccessNotice={(msg) => showFeedback('success', msg)}
              onErrorNotice={(msg) => showFeedback('error', msg)}
            />

            {/* 3. Custom Announcement Composer */}
            <AnnouncementComposer
              initialMessage={draftMessage}
              initialType={draftType}
              initialGate={draftGate}
              gates={schoolInfo.gates}
              onPreviewPublish={handleOpenPreviewModal}
              isPublishing={isPublishing}
            />

            {/* 4. Announcement History */}
            <AnnouncementHistory
              history={history}
              isLoading={isLoadingHistory}
              onReuse={handleReuseHistory}
            />
          </>
        )}

        {/* Admin Manage Senders Tab */}
        {activeTab === 'senders' && user.role === 'admin' && (
          <ManageSenders
            selectedSchoolId={effectiveSchoolId}
            currentUserId={user.id}
            onSuccessNotice={(msg) => showFeedback('success', msg)}
            onErrorNotice={(msg) => showFeedback('error', msg)}
          />
        )}

        {/* QR Code Tab */}
        {activeTab === 'qr' && (
          <QrCodeSection
            parentUrl={parentUrl}
            schoolName={schoolInfo.name}
            subTitle={schoolInfo.subTitle}
            logoUrl={schoolInfo.logoUrl}
          />
        )}
      </main>

      {/* Confirmation Modal */}
      <PublishConfirmModal
        isOpen={isConfirmModalOpen}
        message={draftMessage}
        type={draftType}
        gateName={draftGate}
        onConfirm={handleConfirmPublish}
        onCancel={() => setIsConfirmModalOpen(false)}
        isPublishing={isPublishing}
      />

      {/* Voluntary Change Password Modal */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        userEmail={user.email}
        onSuccessNotice={(msg) => showFeedback('success', msg)}
      />
    </div>
  );
}
