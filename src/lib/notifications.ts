import { Announcement } from '../types/announcement';
import { ANNOUNCEMENT_TYPE_MAP } from './quickAnnouncements';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

const PREF_KEY_PREFIX = 'nidaa_browser_push_enabled_';
const BANNER_DISMISSED_PREFIX = 'nidaa_browser_push_banner_dismissed_';

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function getStoredNotificationPref(schoolKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${PREF_KEY_PREFIX}${schoolKey}`) === 'true';
  } catch {
    return false;
  }
}

export function setStoredNotificationPref(schoolKey: string, enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PREF_KEY_PREFIX}${schoolKey}`, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in private mode
  }
}

export function getNotificationBannerDismissed(schoolKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${BANNER_DISMISSED_PREFIX}${schoolKey}`) === 'true';
  } catch {
    return false;
  }
}

export function setNotificationBannerDismissed(schoolKey: string, dismissed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${BANNER_DISMISSED_PREFIX}${schoolKey}`,
      dismissed ? 'true' : 'false'
    );
  } catch {
    // Ignore storage errors
  }
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }

  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => reg)
      .catch(() => null);
  }

  return swRegistrationPromise;
}

export interface RequestPermissionResult {
  granted: boolean;
  permission: NotificationPermissionState;
  blockedByContext?: boolean;
}

export async function requestBrowserNotificationPermission(): Promise<RequestPermissionResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { granted: false, permission: 'unsupported' };
  }

  // Register SW in parallel (best-effort)
  void registerNotificationServiceWorker();

  if (window.Notification.permission === 'granted') {
    return { granted: true, permission: 'granted' };
  }

  if (window.Notification.permission === 'denied') {
    return { granted: false, permission: 'denied' };
  }

  try {
    const permission = await window.Notification.requestPermission();
    const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
    return {
      granted: permission === 'granted',
      permission,
      blockedByContext: permission === 'denied' && isInIframe,
    };
  } catch {
    return {
      granted: false,
      permission: window.Notification.permission,
      blockedByContext: typeof window !== 'undefined' && window.self !== window.top,
    };
  }
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const existing = await registerNotificationServiceWorker();
    if (existing) {
      return existing;
    }

    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 1000);
    });
    return await Promise.race([readyPromise, timeoutPromise]);
  } catch {
    return null;
  }
}

interface ExtendedNotificationOptions extends NotificationOptions {
  renotify?: boolean;
}

async function showRawNotification(
  title: string,
  options: ExtendedNotificationOptions,
  targetUrl: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }

  // Prefer ServiceWorkerRegistration.showNotification (required on Android Chrome & works cleanly on desktop)
  try {
    const registration = await getActiveServiceWorkerRegistration();
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(title, options);
      return true;
    }
  } catch {
    // Fallback to standard Notification API below
  }

  try {
    const notification = new window.Notification(title, options);
    notification.onclick = () => {
      try {
        window.focus();
        if (targetUrl && window.location.pathname !== targetUrl) {
          window.location.href = targetUrl;
        }
      } catch {
        // Ignore focus errors
      }
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function sendSchoolAnnouncementNotification(params: {
  announcement: Announcement;
  schoolName: string;
  schoolLogoUrl?: string | null;
  schoolUrl: string;
}): Promise<boolean> {
  const { announcement, schoolName, schoolLogoUrl, schoolUrl } = params;
  const typeMeta = ANNOUNCEMENT_TYPE_MAP[announcement.type];
  const typeLabel = typeMeta?.label || 'إعلان جديد';

  const title = `${schoolName} • ${typeLabel}`;
  const bodyLines = [announcement.message];
  if (announcement.gate_name && announcement.gate_name.trim()) {
    bodyLines.push(`📍 ${announcement.gate_name.trim()}`);
  }

  const options: ExtendedNotificationOptions = {
    body: bodyLines.join('\n'),
    tag: `nidaa-school-${announcement.school_id || 'main'}-announcement-${announcement.id}`,
    renotify: true,
    dir: 'rtl',
    lang: 'ar',
    icon: schoolLogoUrl || undefined,
    badge: schoolLogoUrl || undefined,
    data: {
      url: schoolUrl,
      announcementId: announcement.id,
      schoolId: announcement.school_id || null,
    },
  };

  return showRawNotification(title, options, schoolUrl);
}

export async function sendNotificationEnabledConfirmation(
  schoolName: string,
  schoolLogoUrl?: string | null,
  schoolUrl = '/'
): Promise<boolean> {
  const options: ExtendedNotificationOptions = {
    body: `تم تفعيل تنبيهات المتصفح بنجاح. ستصلك إشعارات انصراف ${schoolName} فور نشرها.`,
    tag: `nidaa-enabled-${schoolName}`,
    renotify: false,
    dir: 'rtl',
    lang: 'ar',
    icon: schoolLogoUrl || undefined,
    data: {
      url: schoolUrl,
    },
  };

  return showRawNotification(`${schoolName} • تم تفعيل التنبيهات`, options, schoolUrl);
}
