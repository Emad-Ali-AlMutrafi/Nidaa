import { Announcement, AnnouncementType, ConnectionStatus, StaffUser, SenderAccount, UserRole, SchoolInfo } from '../types/announcement';
import { getSupabaseClient } from './supabase';

const STAFF_TOKEN_KEY = 'school_dismissal_staff_token';
const STAFF_USER_KEY = 'school_dismissal_staff_user';

export function getStoredStaffToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STAFF_TOKEN_KEY);
}

export function getStoredStaffUser(): StaffUser | null {
  if (typeof window === 'undefined') return null;
  const userJson = localStorage.getItem(STAFF_USER_KEY);
  if (!userJson) return null;
  try {
    return JSON.parse(userJson);
  } catch {
    return null;
  }
}

export function saveStaffSession(token: string, user: StaffUser) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STAFF_TOKEN_KEY, token);
  localStorage.setItem(STAFF_USER_KEY, JSON.stringify(user));
}

export function clearStaffSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STAFF_TOKEN_KEY);
  localStorage.removeItem(STAFF_USER_KEY);
}

/**
 * Fetch current active announcement
 */
export async function fetchActiveAnnouncement(): Promise<Announcement | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.warn('Supabase fetch active announcement error, falling back:', error.message);
      } else {
        return (data as Announcement) || null;
      }
    } catch (e) {
      console.warn('Supabase fetch exception, falling back:', e);
    }
  }

  // Fallback to Express backend
  try {
    const res = await fetch('/api/announcements/active', {
      headers: { 'Accept': 'application/json' },
    });
    if (!res.ok) throw new Error('Failed to fetch active announcement');
    const json = await res.json();
    return json.announcement || null;
  } catch (err) {
    console.error('Fetch active announcement error:', err);
    return null;
  }
}

/**
 * Fetch announcement history (for staff dashboard)
 */
export async function fetchAnnouncementHistory(): Promise<Announcement[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) {
        console.warn('Supabase history fetch error, falling back:', error.message);
      } else if (data) {
        return data as Announcement[];
      }
    } catch (e) {
      console.warn('Supabase history exception, falling back:', e);
    }
  }

  // Fallback to Express backend
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/announcements/history', {
      headers: {
        'Accept': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) throw new Error('Failed to fetch announcement history');
    const json = await res.json();
    return json.announcements || [];
  } catch (err) {
    console.error('Fetch announcement history error:', err);
    return [];
  }
}

/**
 * Publish a new announcement
 */
export async function publishAnnouncement(
  message: string,
  type: AnnouncementType,
  gateName?: string | null
): Promise<{ success: boolean; announcement?: Announcement; error?: string }> {
  const trimmed = message.trim();
  if (!trimmed) {
    return { success: false, error: 'الرجاء كتابة نص الإعلان أولاً' };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      // First attempt Supabase atomic RPC function
      const { data: rpcData, error: rpcError } = await supabase.rpc('publish_announcement', {
        p_message: trimmed,
        p_type: type,
        p_gate_name: gateName || null,
      });

      if (!rpcError && rpcData) {
        return { success: true, announcement: rpcData as Announcement };
      }

      // If RPC is not defined in Supabase yet, use transactional client operations
      await supabase.from('announcements').update({ is_active: false }).eq('is_active', true);
      const { data: insertData, error: insertError } = await supabase
        .from('announcements')
        .insert({
          message: trimmed,
          type,
          is_active: true,
          gate_name: gateName || null,
        })
        .select()
        .single();

      if (insertError) {
        console.warn('Supabase direct insert error:', insertError.message);
        throw insertError;
      }
      return { success: true, announcement: insertData as Announcement };
    } catch (e: unknown) {
      const err = e as { message?: string };
      console.warn('Supabase publish failed, trying local server fallback:', err.message);
    }
  }

  // Express backend publish
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/announcements', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message: trimmed, type, gate_name: gateName || null }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر نشر الإعلان، يرجى المحاولة مرة أخرى' };
    }
    return { success: true, announcement: json.announcement };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لنشر الإعلان' };
  }
}

/**
 * End the currently active announcement
 */
export async function endActiveAnnouncement(): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error: rpcError } = await supabase.rpc('end_active_announcement');
      if (!rpcError) {
        return { success: true };
      }

      const { error: updateError } = await supabase
        .from('announcements')
        .update({ is_active: false })
        .eq('is_active', true);

      if (!updateError) {
        return { success: true };
      }
    } catch (e) {
      console.warn('Supabase end announcement failed, trying local server:', e);
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/announcements/end', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر إنهاء حالة الانصراف' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لإنهاء الحالة' };
  }
}

/**
 * Unified Realtime Subscription
 * Handles Supabase Realtime or Server-Sent Events (SSE) with auto-reconnect
 */
export function subscribeToAnnouncements(
  onUpdate: (announcement: Announcement | null) => void,
  onStatusChange: (status: ConnectionStatus) => void
): () => void {
  const supabase = getSupabaseClient();

  if (supabase) {
    onStatusChange('connecting');
    const channel = supabase
      .channel('announcements-realtime-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        async (payload) => {
          // Whenever an INSERT or UPDATE happens, fetch the authoritative latest active announcement
          try {
            const active = await fetchActiveAnnouncement();
            onUpdate(active);
          } catch {
            if (payload.new && (payload.new as Announcement).is_active) {
              onUpdate(payload.new as Announcement);
            } else {
              onUpdate(null);
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          onStatusChange('connected');
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          onStatusChange('disconnected');
        } else {
          onStatusChange('connecting');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }

  // Server-Sent Events (SSE) fallback with auto-reconnection
  let eventSource: EventSource | null = null;
  let isClosed = false;
  let reconnectTimer: number | null = null;

  function connectSSE() {
    if (isClosed) return;
    onStatusChange('connecting');

    try {
      eventSource = new EventSource('/api/announcements/stream');

      eventSource.onopen = () => {
        onStatusChange('connected');
      };

      eventSource.addEventListener('announcement_update', (event) => {
        try {
          const data = JSON.parse(event.data);
          onUpdate(data.announcement || null);
        } catch (err) {
          console.error('Failed to parse announcement event:', err);
        }
      });

      eventSource.onerror = () => {
        onStatusChange('disconnected');
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }

        if (!isClosed && !reconnectTimer) {
          onStatusChange('connecting');
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSSE();
          }, 3000);
        }
      };
    } catch {
      onStatusChange('disconnected');
    }
  }

  connectSSE();

  return () => {
    isClosed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
    }
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}

/**
 * Staff Login - checks server managed sender accounts, active status, and temporary password flag
 */
export async function loginStaff(
  email: string,
  password: string
): Promise<{ success: boolean; user?: StaffUser; error?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'بيانات الدخول غير صحيحة' };
    }

    saveStaffSession(json.token, json.user);
    return { success: true, user: json.user };
  } catch {
    // If local fetch fails, fallback to Supabase client if configured
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (!error && data.user) {
          const staffUser: StaffUser = {
            id: data.user.id,
            name: data.user.user_metadata?.full_name || data.user.email?.split('@')[0] || 'مشرف الانصراف',
            role: (data.user.user_metadata?.role as UserRole) || 'sender',
            email: data.user.email || email,
            must_change_password: Boolean(data.user.user_metadata?.must_change_password),
            is_active: data.user.user_metadata?.is_active ?? true,
          };
          saveStaffSession(data.session?.access_token || 'supabase_token', staffUser);
          return { success: true, user: staffUser };
        }
      } catch (e) {
        console.warn('Supabase auth sign in error:', e);
      }
    }
    return { success: false, error: 'تعذر الاتصال بخادم تسجيل الدخول' };
  }
}

/**
 * Change Staff Password (both mandatory first login and voluntary)
 */
export async function changePassword(
  currentPassword: string,
  newPassword: string,
  email?: string
): Promise<{ success: boolean; user?: StaffUser; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
        email: email || getStoredStaffUser()?.email,
      }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'فشل تغيير كلمة المرور' };
    }

    if (json.user) {
      const currentUser = getStoredStaffUser();
      const updatedUser: StaffUser = {
        ...(currentUser || {}),
        ...json.user,
        must_change_password: false,
      };
      saveStaffSession(token || 'token', updatedUser);
      return { success: true, user: updatedUser };
    }

    return { success: true };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم لتغيير كلمة المرور' };
  }
}

/**
 * Fetch all senders (Admin only)
 */
export async function fetchSenders(): Promise<{ senders: SenderAccount[]; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/admin/senders', {
      headers: {
        'Accept': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });

    const json = await res.json();
    if (!res.ok) {
      return { senders: [], error: json.error || 'تعذر جلب قائمة المرسلين' };
    }

    return { senders: json.senders || [] };
  } catch {
    return { senders: [], error: 'فشل الاتصال بالخادم لجلب قائمة المرسلين' };
  }
}

/**
 * Create a new sender account (Admin only)
 * Creates account on server with cryptographically hashed temporary password.
 * NEVER creates user client-side via supabase.auth.signUp()
 */
export async function createSender(data: {
  name: string;
  email: string;
  temp_password: string;
  is_active: boolean;
  role?: 'admin' | 'sender';
}): Promise<{ success: boolean; sender?: SenderAccount; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/admin/senders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر إنشاء حساب المرسل' };
    }

    return { success: true, sender: json.sender };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لإنشاء الحساب' };
  }
}

/**
 * Toggle sender status active/inactive (Admin only)
 */
export async function toggleSenderStatus(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; sender?: SenderAccount; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/admin/senders/${id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ is_active: isActive }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر تعديل حالة المرسل' };
    }

    return { success: true, sender: json.sender };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لتعديل حالة المرسل' };
  }
}

/**
 * Reset sender temporary password (Admin only)
 */
export async function resetSenderPassword(
  id: string,
  tempPassword: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/admin/senders/${id}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ temp_password: tempPassword }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر إعادة تعيين كلمة المرور' };
    }

    return { success: true, message: json.message };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لإعادة التعيين' };
  }
}

/**
 * Update sender name (Admin only)
 */
export async function updateSenderName(
  id: string,
  name: string
): Promise<{ success: boolean; name?: string; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/admin/senders/${id}/name`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ name }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر تعديل اسم المرسل' };
    }

    return { success: true, name: json.sender?.name || name };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لتعديل الاسم' };
  }
}

/**
 * Fetch school info and gates
 */
export async function fetchSchoolInfo(): Promise<SchoolInfo> {
  const defaultInfo: SchoolInfo = {
    name: 'مدرسة الأندلس الأهلية',
    subTitle: 'نظام متابعة انصراف الطلاب المباشر',
    gates: [
      'البوابة الرئيسية',
      'البوابة رقم 2 (الساحة الشرقية)',
      'بوابة الروضة والصفوف المبكرة',
      'بوابة مسار الحافلات',
    ],
  };

  try {
    const res = await fetch('/api/school-info');
    if (res.ok) {
      const data = await res.json();
      return {
        name: data.name || defaultInfo.name,
        subTitle: data.subTitle || defaultInfo.subTitle,
        gates: Array.isArray(data.gates) && data.gates.length > 0 ? data.gates : defaultInfo.gates,
      };
    }
    return defaultInfo;
  } catch {
    return defaultInfo;
  }
}

/**
 * Update school info and gates (Admin only)
 */
export async function updateSchoolInfo(data: {
  name?: string;
  subTitle?: string;
  gates?: string[];
}): Promise<{ success: boolean; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/school-info', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر تحديث إعدادات المدرسة' };
    }

    return { success: true };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لتحديث إعدادات المدرسة' };
  }
}

/**
 * Check current active session against server
 */
export async function checkCurrentSession(): Promise<{ isValid: boolean; user?: StaffUser; error?: string }> {
  const token = getStoredStaffToken();
  if (!token) return { isValid: false };
  try {
    const res = await fetch('/api/auth/me', {
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        clearStaffSession();
      }
      const json = await res.json().catch(() => ({}));
      return { isValid: false, error: json.error };
    }
    const json = await res.json();
    return { isValid: true, user: json.user };
  } catch {
    return { isValid: true };
  }
}

/**
 * Delete a sender account (Admin only)
 */
export async function deleteSender(id: string): Promise<{ success: boolean; error?: string }> {
  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/admin/senders/${id}`, {
      method: 'DELETE',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر حذف حساب المرسل' };
    }

    return { success: true };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لحذف المرسل' };
  }
}
