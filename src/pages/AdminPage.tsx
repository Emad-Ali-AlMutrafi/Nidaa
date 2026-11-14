import { useState, useEffect, useRef } from 'react';
import {
  Announcement,
  AnnouncementType,
  ConnectionStatus,
  QuickAnnouncementItem,
  StaffUser,
  SchoolInfo,
  SchoolRecord,
} from '../types/announcement';
import {
  fetchActiveAnnouncement,
  fetchAnnouncementHistory,
  publishAnnouncement,
  endActiveAnnouncement,
  subscribeToAnnouncements,
  clearStaffSession,
  fetchSchoolInfo,
  updateSchoolInfo,
  fetchAllSchools,
  uploadSchoolLogo,
} from '../lib/api';
import { ManageSenders } from '../components/staff/ManageSenders';
import { ManageSchools } from '../components/staff/ManageSchools';
import { CurrentAnnouncementCard } from '../components/staff/CurrentAnnouncementCard';
import { QuickAnnouncements } from '../components/staff/QuickAnnouncements';
import { AnnouncementComposer } from '../components/staff/AnnouncementComposer';
import { PublishConfirmModal } from '../components/staff/PublishConfirmModal';
import { AnnouncementHistory } from '../components/staff/AnnouncementHistory';
import { QrCodeSection } from '../components/staff/QrCodeSection';
import { ChangePasswordModal } from '../components/staff/ChangePasswordModal';
import { ConnectionStatusBadge } from '../components/parent/ConnectionStatusBadge';
import {
  ShieldCheck,
  Users,
  MessageSquare,
  Settings,
  ExternalLink,
  LogOut,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Save,
  Send,
  Building2,
  Upload,
  Copy,
  Check,
  Image as ImageIcon,
  Link2,
} from 'lucide-react';

interface Props {
  user: StaffUser;
  onLogout: () => void;
  onNavigateSend: () => void;
  onNavigateParent: (slug?: string) => void;
}

const DEFAULT_SCHOOL_DATA: SchoolInfo = {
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

export function AdminPage({ user, onLogout, onNavigateSend, onNavigateParent }: Props) {
  const isSuperAdmin = Boolean(user.is_super_admin);

  const [activeTab, setActiveTab] = useState<'schools' | 'senders' | 'broadcast' | 'school'>(
    isSuperAdmin ? 'schools' : 'senders'
  );
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [isLoadingSchools, setIsLoadingSchools] = useState<boolean>(isSuperAdmin);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(user.school_id ?? null);

  const [activeAnnouncement, setActiveAnnouncement] = useState<Announcement | null>(null);
  const [history, setHistory] = useState<Announcement[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  // Announcement composer state
  const [draftMessage, setDraftMessage] = useState('');
  const [draftType, setDraftType] = useState<AnnouncementType>('START');
  const [draftGate, setDraftGate] = useState<string | null>(null);
  const [selectedQuickId, setSelectedQuickId] = useState<string | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  // School settings state
  const [schoolData, setSchoolData] = useState<SchoolInfo>(DEFAULT_SCHOOL_DATA);
  const [schoolReady, setSchoolReady] = useState(false);
  const [newGateName, setNewGateName] = useState('');
  const [isSavingSchool, setIsSavingSchool] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [copiedSchoolLink, setCopiedSchoolLink] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Feedback notifications
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const loadSchoolsList = async () => {
    if (!isSuperAdmin) return;
    setIsLoadingSchools(true);
    try {
      const res = await fetchAllSchools();
      if (res.schools) {
        setSchools(res.schools);
        setSelectedSchoolId((prev) => {
          if (prev && res.schools.some((s) => s.id === prev)) return prev;
          return res.schools[0]?.id ?? prev ?? null;
        });
      }
    } catch {
      // ignore if schools table not yet created
    } finally {
      setIsLoadingSchools(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      loadSchoolsList();
    }
  }, [isSuperAdmin]);

  const effectiveSchoolId = selectedSchoolId ?? schoolData.id ?? user.school_id ?? null;

  // Load selected school info, active announcement, and history whenever selectedSchoolId changes
  useEffect(() => {
    let mounted = true;
    setIsLoadingHistory(true);

    async function loadSchoolScopedData() {
      try {
        const info = await fetchSchoolInfo({ schoolId: selectedSchoolId ?? user.school_id ?? null });
        if (!mounted) return;
        setSchoolData(info);
        setSchoolReady(true);

        const targetId = info.id ?? selectedSchoolId ?? user.school_id ?? null;
        const [active, hist] = await Promise.all([
          fetchActiveAnnouncement(targetId),
          fetchAnnouncementHistory(targetId),
        ]);
        if (mounted) {
          setActiveAnnouncement(active);
          setHistory(hist);
          setIsLoadingHistory(false);
        }
      } catch (e) {
        console.error('Error loading admin page data:', e);
        if (mounted) setIsLoadingHistory(false);
      }
    }

    loadSchoolScopedData();

    return () => {
      mounted = false;
    };
  }, [selectedSchoolId, user.school_id]);

  // Realtime subscription scoped to active school
  useEffect(() => {
    if (!schoolReady) return;
    const unsubscribe = subscribeToAnnouncements(
      (updated) => {
        setActiveAnnouncement(updated);
        fetchAnnouncementHistory(effectiveSchoolId).then(setHistory).catch(() => {});
      },
      setConnectionStatus,
      effectiveSchoolId
    );

    return () => {
      unsubscribe();
    };
  }, [schoolReady, effectiveSchoolId]);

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
        showFeedback('success', 'تم نشر الإعلان بنجاح وتحديث شاشات أولياء الأمور والمرسلين');
        const updatedHistory = await fetchAnnouncementHistory(effectiveSchoolId);
        setHistory(updatedHistory);
      } else {
        showFeedback('error', res.error || 'تعذر نشر الإعلان');
      }
    } catch {
      showFeedback('error', 'حدث خطأ أثناء الاتصال بالخادم لنشر الإعلان');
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
      showFeedback('error', 'حدث خطأ أثناء إنهاء الحالة');
    } finally {
      setIsEnding(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const res = await uploadSchoolLogo(file, schoolData.slug || 'school');
      if (res.success && res.logoUrl) {
        setSchoolData((prev) => ({ ...prev, logoUrl: res.logoUrl }));
        showFeedback('success', 'تم رفع الشعار بنجاح — اضغط "حفظ التعديلات" لتثبيته');
      } else {
        showFeedback('error', res.error || 'تعذر معالجة صورة الشعار');
      }
    } catch {
      showFeedback('error', 'حدث خطأ أثناء رفع الشعار');
    } finally {
      setIsUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleSaveSchoolInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSchool(true);
    try {
      const res = await updateSchoolInfo({
        ...schoolData,
        schoolId: effectiveSchoolId,
      });
      if (res.success) {
        if (res.schoolInfo) {
          setSchoolData(res.schoolInfo);
        }
        if (isSuperAdmin) {
          await loadSchoolsList();
        }
        showFeedback('success', 'تم حفظ إعدادات المدرسة والشعار وبوابات الانصراف بنجاح');
      } else {
        showFeedback('error', res.error || 'تعذر حفظ الإعدادات');
      }
    } catch {
      showFeedback('error', 'فشل الاتصال بالخادم لحفظ الإعدادات');
    } finally {
      setIsSavingSchool(false);
    }
  };

  const handleAddGate = () => {
    if (!newGateName.trim()) return;
    if (schoolData.gates.includes(newGateName.trim())) {
      showFeedback('error', 'اسم البوابة موجود بالفعل');
      return;
    }
    setSchoolData((prev) => ({
      ...prev,
      gates: [...prev.gates, newGateName.trim()],
    }));
    setNewGateName('');
  };

  const handleRemoveGate = (gateName: string) => {
    setSchoolData((prev) => ({
      ...prev,
      gates: prev.gates.filter((g) => g !== gateName),
    }));
  };

  const parentPath = schoolData.slug && schoolData.slug !== 'main' ? `/s/${schoolData.slug}` : '/';
  const parentUrl = typeof window !== 'undefined' ? `${window.location.origin}${parentPath}` : parentPath;

  const handleCopyParentUrl = () => {
    navigator.clipboard.writeText(parentUrl);
    setCopiedSchoolLink(true);
    setTimeout(() => setCopiedSchoolLink(false), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-100/90 text-slate-900 pb-16 selection:bg-blue-100">
      {/* Admin Top Header */}
      <header className="w-full bg-slate-900 text-white border-b border-slate-800 shadow-md sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {schoolData.logoUrl ? (
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-700 flex items-center justify-center shadow-lg shrink-0 p-1 overflow-hidden">
                  <img
                    src={schoolData.logoUrl}
                    alt={schoolData.name}
                    className="w-full h-full object-contain rounded-lg"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-600/30 shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold text-white leading-tight">
                    لوحة الإدارة والمشرفين
                  </h1>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/40 font-bold">
                    {isSuperAdmin ? 'Super Admin' : 'Admin'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 font-medium">
                  {schoolData.name} · التحكم الشامل وإدارة المرسلين
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <ConnectionStatusBadge status={connectionStatus} className="bg-slate-800 text-slate-200 border-slate-700" />

              {/* Link to /send */}
              <button
                onClick={onNavigateSend}
                type="button"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                title="الانتقال إلى شاشة إرسال الإعلانات المباشرة"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">شاشة الإرسال (/send)</span>
              </button>

              {/* Link to Parent View */}
              <button
                onClick={() => onNavigateParent(schoolData.slug)}
                type="button"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="معاينة شاشة أولياء الأمور لهذه المدرسة"
              >
                <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
                <span className="hidden sm:inline">شاشة الأولياء</span>
              </button>

              {/* Change Password */}
              <button
                onClick={() => setIsChangePasswordOpen(true)}
                type="button"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="تغيير كلمة المرور الخاصة بك"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">كلمة المرور</span>
              </button>

              {/* Logout */}
              <button
                onClick={() => {
                  clearStaffSession();
                  onLogout();
                }}
                type="button"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-semibold bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="تسجيل الخروج"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 mt-3 pt-3 border-t border-slate-800/80 overflow-x-auto pb-1">
            {isSuperAdmin && (
              <button
                onClick={() => setActiveTab('schools')}
                type="button"
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                  activeTab === 'schools'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>إدارة المدارس</span>
              </button>
            )}

            <button
              onClick={() => setActiveTab('senders')}
              type="button"
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'senders'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>إدارة المرسلين</span>
            </button>

            <button
              onClick={() => setActiveTab('broadcast')}
              type="button"
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'broadcast'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>إرسال الإعلانات والسجل</span>
            </button>

            <button
              onClick={() => setActiveTab('school')}
              type="button"
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'school'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>إعدادات المدرسة ورمز QR</span>
            </button>
          </div>
        </div>
      </header>

      {/* Active School Context Bar for Super Admin */}
      {isSuperAdmin && schools.length > 0 && (
        <div className="bg-blue-950 text-white border-b border-blue-900">
          <div className="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <Building2 className="w-4 h-4 text-blue-300 shrink-0" />
              <span className="text-blue-200 font-semibold">المدرسة قيد الإدارة حالياً:</span>
              <select
                value={effectiveSchoolId || ''}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="bg-blue-900 border border-blue-700 text-white text-xs font-bold rounded-lg px-3 py-1 outline-none focus:border-blue-400"
              >
                {schools.map((sch) => (
                  <option key={sch.id} value={sch.id}>
                    {sch.name} ({sch.slug === 'main' ? '/' : `/s/${sch.slug}`})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-blue-300 font-mono" dir="ltr">
                {parentPath}
              </span>
              <button
                type="button"
                onClick={() => onNavigateParent(schoolData.slug)}
                className="px-2.5 py-1 rounded-lg bg-blue-800 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
                <span>فتح صفحة المدرسة</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* Super Admin Tab: Manage Schools */}
        {activeTab === 'schools' && isSuperAdmin && (
          <ManageSchools
            schools={schools}
            isLoading={isLoadingSchools}
            selectedSchoolId={effectiveSchoolId}
            onSelectSchool={(school) => {
              setSelectedSchoolId(school.id);
              showFeedback('success', `تم التحويل لإدارة "${school.name}"`);
            }}
            onRefreshSchools={loadSchoolsList}
            onPreviewSchoolPage={(slug) => onNavigateParent(slug)}
            onSuccessNotice={(msg) => showFeedback('success', msg)}
            onErrorNotice={(msg) => showFeedback('error', msg)}
          />
        )}

        {/* Tab 1: Manage Senders */}
        {activeTab === 'senders' && (
          <ManageSenders
            isSuperAdmin={isSuperAdmin}
            schools={schools}
            selectedSchoolId={effectiveSchoolId}
            currentUserId={user.id}
            onSuccessNotice={(msg) => showFeedback('success', msg)}
            onErrorNotice={(msg) => showFeedback('error', msg)}
          />
        )}

        {/* Tab 2: Broadcast & History */}
        {activeTab === 'broadcast' && (
          <>
            <CurrentAnnouncementCard
              announcement={activeAnnouncement}
              onEndAnnouncement={handleEndAnnouncement}
              isEnding={isEnding}
            />

            <QuickAnnouncements
              onSelectQuick={handleSelectQuick}
              selectedId={selectedQuickId}
              schoolId={effectiveSchoolId}
              onSuccessNotice={(msg) => showFeedback('success', msg)}
              onErrorNotice={(msg) => showFeedback('error', msg)}
            />

            <AnnouncementComposer
              initialMessage={draftMessage}
              initialType={draftType}
              initialGate={draftGate}
              gates={schoolData.gates}
              onPreviewPublish={handleOpenPreviewModal}
              isPublishing={isPublishing}
            />

            <AnnouncementHistory
              history={history}
              isLoading={isLoadingHistory}
              onReuse={(item) => {
                setDraftMessage(item.message);
                setDraftType(item.type);
                setDraftGate(item.gate_name || null);
                setSelectedQuickId(null);
                window.scrollTo({ top: 300, behavior: 'smooth' });
                showFeedback('success', 'تم تحميل نص الإعلان في مسودة النشر للتعديل');
              }}
            />
          </>
        )}

        {/* Tab 3: School Settings & QR Code */}
        {activeTab === 'school' && (
          <div className="space-y-6">
            {/* Independent URL Banner */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Link2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900">
                    رابط صفحة أولياء الأمور المستقل لهذه المدرسة
                  </h4>
                  <p className="text-xs font-mono text-slate-600 truncate mt-0.5" dir="ltr">
                    {parentUrl}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyParentUrl}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSchoolLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedSchoolLink ? 'تم النسخ!' : 'نسخ الرابط'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateParent(schoolData.slug)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>فتح الصفحة</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
              <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-100">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    إعدادات المدرسة والشعار وبوابات الانصراف
                  </h3>
                  <p className="text-xs text-slate-500">
                    تعديل الاسم والشعار الظاهر لأولياء الأمور وقائمة بوابات الخروج
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveSchoolInfo} className="space-y-5">
                {/* School Logo Upload */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <label className="block text-xs font-bold text-slate-700 mb-3">
                    شعار المدرسة (يظهر في شاشة الأولياء وملصق QR):
                  </label>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden p-1 shrink-0 shadow-2xs">
                      {schoolData.logoUrl ? (
                        <img
                          src={schoolData.logoUrl}
                          alt={schoolData.name}
                          className="w-full h-full object-contain rounded-lg"
                        />
                      ) : (
                        <ImageIcon className="w-7 h-7 text-slate-300" />
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={isUploadingLogo}
                          onClick={() => logoInputRef.current?.click()}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Upload className="w-4 h-4 text-blue-600" />
                          <span>{isUploadingLogo ? 'جاري رفع الشعار...' : 'رفع شعار جديد'}</span>
                        </button>

                        {schoolData.logoUrl && (
                          <button
                            type="button"
                            onClick={() => setSchoolData((prev) => ({ ...prev, logoUrl: null }))}
                            className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                          >
                            إزالة الشعار
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        يُفضّل شعار بخلفية شفافة أو مربعة (PNG / JPG). لا تنسَ الضغط على "حفظ التعديلات".
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      اسم المدرسة:
                    </label>
                    <input
                      type="text"
                      required
                      value={schoolData.name}
                      onChange={(e) => setSchoolData({ ...schoolData, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:border-blue-500 focus:bg-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الوصف الفرعي للنظام:
                    </label>
                    <input
                      type="text"
                      required
                      value={schoolData.subTitle}
                      onChange={(e) => setSchoolData({ ...schoolData, subTitle: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm focus:border-blue-500 focus:bg-white outline-none"
                    />
                  </div>
                </div>

                {/* Gates Management */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    قائمة بوابات المدرسة المتاحة للإعلانات:
                  </label>

                  <div className="space-y-2 mb-3">
                    {schoolData.gates.map((gate) => (
                      <div
                        key={gate}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800"
                      >
                        <span className="font-semibold">{gate}</span>
                        {schoolData.gates.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveGate(gate)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="حذف البوابة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newGateName}
                      onChange={(e) => setNewGateName(e.target.value)}
                      placeholder="اسم بوابة جديدة (مثال: بوابة الصالة الرياضية)"
                      className="flex-1 px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-900 focus:border-blue-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddGate}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة بوابة</span>
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingSchool}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingSchool ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* QR Code Section */}
            <QrCodeSection
              parentUrl={parentUrl}
              schoolName={schoolData.name}
              subTitle={schoolData.subTitle}
              logoUrl={schoolData.logoUrl}
            />
          </div>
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

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        userEmail={user.email}
        onSuccessNotice={(msg) => showFeedback('success', msg)}
      />
    </div>
  );
}
