import { AnnouncementType, QuickAnnouncementItem } from '../types/announcement';

export const QUICK_ANNOUNCEMENTS: QuickAnnouncementItem[] = [
  {
    id: 'start-all',
    title: '🟢 بدء الانصراف العام',
    message: 'بدأ الآن انصراف الطلاب والطالبات لجميع الصفوف.',
    type: 'START',
    category: 'start',
  },
  {
    id: 'start-grade-1-2',
    title: '🟢 الصف الأول والثاني',
    message: 'بدأ انصراف طلاب الصف الأول والثاني الابتدائي.',
    type: 'START',
    category: 'start',
  },
  {
    id: 'start-grade-3-4',
    title: '🟢 الصف الثالث والرابع',
    message: 'بدأ انصراف طلاب الصف الثالث والرابع الابتدائي.',
    type: 'START',
    category: 'start',
  },
  {
    id: 'start-grade-5-6',
    title: '🟢 الصف الخامس والسادس',
    message: 'بدأ انصراف طلاب الصف الخامس والسادس الابتدائي.',
    type: 'START',
    category: 'start',
  },
  {
    id: 'start-intermediate',
    title: '🟢 المرحلة المتوسطة',
    message: 'بدأ انصراف طلاب المرحلة المتوسطة.',
    type: 'START',
    category: 'start',
  },
  {
    id: 'wait-prep',
    title: '🟡 يرجى الانتظار',
    message: 'يرجى الانتظار، جاري تحضير الطلاب وتنظيم صفوف الخروج.',
    type: 'WAIT',
    category: 'wait',
  },
  {
    id: 'wait-traffic',
    title: '🟡 الانتظار في مسار المركبات',
    message: 'يرجى التزام مسار السيارات المخصص وعدم إيقاف المركبة بشكل مزدوج.',
    type: 'WAIT',
    category: 'wait',
  },
  {
    id: 'paused-organizing',
    title: '🔴 توقف مؤقت',
    message: 'توقف الانصراف مؤقتاً لدقائق لتنظيم حركة المرور وسلامة الطلاب.',
    type: 'PAUSED',
    category: 'paused',
  },
  {
    id: 'gate-main',
    title: '🔵 التوجه للبوابة الرئيسية',
    message: 'يرجى من أولياء الأمور التوجه للبوابة الرئيسية لاستلام الطلاب.',
    type: 'GATE',
    category: 'gate',
  },
  {
    id: 'gate-2',
    title: '🔵 التوجه للبوابة رقم 2',
    message: 'يرجى من أولياء الأمور التوجه للبوابة رقم 2 (الساحة الشرقية).',
    type: 'GATE',
    category: 'gate',
  },
  {
    id: 'bus-dismissal',
    title: '🔵 انصراف الحافلات',
    message: 'بدأ الآن ركوب وانصراف حافلات النقل المدرسي.',
    type: 'INFO',
    category: 'bus',
  },
  {
    id: 'ended-dismissal',
    title: '⚪ انتهاء الانصراف',
    message: 'تم بحمد الله انتهاء فترة الانصراف المدرسي بالكامل، شكراً لتعاونكم.',
    type: 'ENDED',
    category: 'ended',
  },
];

export interface AnnouncementTypeMeta {
  type: AnnouncementType;
  label: string;
  statusText: string;
  dotColor: string;
  bgLight: string;
  textColor: string;
  borderColor: string;
  bannerBg: string;
  iconName: string;
}

export const ANNOUNCEMENT_TYPE_MAP: Record<AnnouncementType, AnnouncementTypeMeta> = {
  START: {
    type: 'START',
    label: 'بدء الانصراف',
    statusText: 'الانصراف جارٍ',
    dotColor: 'bg-emerald-500 shadow-emerald-500/50',
    bgLight: 'bg-emerald-50/90',
    textColor: 'text-emerald-900',
    borderColor: 'border-emerald-200',
    bannerBg: 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white',
    iconName: 'play-circle',
  },
  WAIT: {
    type: 'WAIT',
    label: 'يرجى الانتظار',
    statusText: 'يرجى الانتظار',
    dotColor: 'bg-amber-500 shadow-amber-500/50',
    bgLight: 'bg-amber-50/90',
    textColor: 'text-amber-950',
    borderColor: 'border-amber-200',
    bannerBg: 'bg-gradient-to-r from-amber-500 to-amber-700 text-white',
    iconName: 'clock',
  },
  PAUSED: {
    type: 'PAUSED',
    label: 'توقف مؤقت',
    statusText: 'الانصراف متوقف مؤقتاً',
    dotColor: 'bg-rose-500 shadow-rose-500/50',
    bgLight: 'bg-rose-50/90',
    textColor: 'text-rose-950',
    borderColor: 'border-rose-200',
    bannerBg: 'bg-gradient-to-r from-rose-600 to-rose-800 text-white',
    iconName: 'pause-circle',
  },
  GATE: {
    type: 'GATE',
    label: 'بوابة الخروج',
    statusText: 'التوجه للبوابة المحددة',
    dotColor: 'bg-blue-500 shadow-blue-500/50',
    bgLight: 'bg-blue-50/90',
    textColor: 'text-blue-950',
    borderColor: 'border-blue-200',
    bannerBg: 'bg-gradient-to-r from-blue-600 to-indigo-700 text-white',
    iconName: 'log-out',
  },
  INFO: {
    type: 'INFO',
    label: 'تنبيه ومعلومات',
    statusText: 'تنبيه للمتابعة',
    dotColor: 'bg-sky-500 shadow-sky-500/50',
    bgLight: 'bg-sky-50/90',
    textColor: 'text-sky-950',
    borderColor: 'border-sky-200',
    bannerBg: 'bg-gradient-to-r from-sky-600 to-blue-700 text-white',
    iconName: 'info',
  },
  ENDED: {
    type: 'ENDED',
    label: 'انتهاء الانصراف',
    statusText: 'انتهى الانصراف المدرسي',
    dotColor: 'bg-slate-400 shadow-slate-400/50',
    bgLight: 'bg-slate-100',
    textColor: 'text-slate-800',
    borderColor: 'border-slate-300',
    bannerBg: 'bg-gradient-to-r from-slate-700 to-slate-800 text-white',
    iconName: 'check-circle',
  },
};
