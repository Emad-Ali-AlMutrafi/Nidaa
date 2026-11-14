import { createClient } from '@supabase/supabase-js';
import { Announcement, AnnouncementType, ConnectionStatus, StaffUser, SenderAccount, SchoolInfo, SchoolRecord, QuickAnnouncementItem } from '../types/announcement';
import { getSupabaseClient, getSupabaseCredentials } from './supabase';
import { QUICK_ANNOUNCEMENTS } from './quickAnnouncements';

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
 * Fetch current active announcement (optionally scoped by schoolId)
 */
export async function fetchActiveAnnouncement(schoolId?: string | null): Promise<Announcement | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      let query = supabase
        .from('announcements')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1);

      if (schoolId) {
        query = query.eq('school_id', schoolId);
      }

      const { data, error } = await query.maybeSingle();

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
    const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
    const res = await fetch(`/api/announcements/active${qs}`, {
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
 * Fetch announcement history (for staff dashboard, optionally scoped by schoolId)
 */
export async function fetchAnnouncementHistory(schoolId?: string | null): Promise<Announcement[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      let query = supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      if (schoolId) {
        query = query.eq('school_id', schoolId);
      }

      const { data, error } = await query;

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
    const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
    const res = await fetch(`/api/announcements/history${qs}`, {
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
 * Publish a new announcement (optionally scoped to schoolId)
 */
export async function publishAnnouncement(
  message: string,
  type: AnnouncementType,
  gateName?: string | null,
  schoolId?: string | null
): Promise<{ success: boolean; announcement?: Announcement; error?: string }> {
  const trimmed = message.trim();
  if (!trimmed) {
    return { success: false, error: 'الرجاء كتابة نص الإعلان أولاً' };
  }

  const storedUser = getStoredStaffUser();
  const effectiveSchoolId = schoolId ?? storedUser?.school_id ?? null;

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      // First attempt Supabase atomic RPC function (4-param multi-school signature)
      const { data: rpcData, error: rpcError } = await supabase.rpc('publish_announcement', {
        p_message: trimmed,
        p_type: type,
        p_gate_name: gateName || null,
        p_school_id: effectiveSchoolId,
      });

      if (!rpcError && rpcData) {
        return { success: true, announcement: rpcData as Announcement };
      }

      // Backward-compatible 3-param RPC fallback if DB hasn't been migrated yet
      if (!effectiveSchoolId) {
        const { data: legacyRpcData, error: legacyRpcErr } = await supabase.rpc('publish_announcement', {
          p_message: trimmed,
          p_type: type,
          p_gate_name: gateName || null,
        });
        if (!legacyRpcErr && legacyRpcData) {
          return { success: true, announcement: legacyRpcData as Announcement };
        }
      }

      // Direct transactional client fallback
      let deactivateQuery = supabase
        .from('announcements')
        .update({ is_active: false })
        .eq('is_active', true);

      if (effectiveSchoolId) {
        deactivateQuery = deactivateQuery.eq('school_id', effectiveSchoolId);
      }
      await deactivateQuery;

      const insertPayload: Record<string, unknown> = {
        message: trimmed,
        type,
        is_active: true,
        gate_name: gateName || null,
      };
      if (effectiveSchoolId) {
        insertPayload.school_id = effectiveSchoolId;
      }

      const { data: insertData, error: insertError } = await supabase
        .from('announcements')
        .insert(insertPayload)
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
      body: JSON.stringify({
        message: trimmed,
        type,
        gate_name: gateName || null,
        school_id: effectiveSchoolId,
      }),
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
 * End the currently active announcement (optionally scoped to schoolId)
 */
export async function endActiveAnnouncement(schoolId?: string | null): Promise<{ success: boolean; error?: string }> {
  const storedUser = getStoredStaffUser();
  const effectiveSchoolId = schoolId ?? storedUser?.school_id ?? null;

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error: rpcError } = await supabase.rpc('end_active_announcement', {
        p_school_id: effectiveSchoolId,
      });
      if (!rpcError) {
        return { success: true };
      }

      if (!effectiveSchoolId) {
        const { error: legacyErr } = await supabase.rpc('end_active_announcement');
        if (!legacyErr) {
          return { success: true };
        }
      }

      let updateQuery = supabase
        .from('announcements')
        .update({ is_active: false })
        .eq('is_active', true);

      if (effectiveSchoolId) {
        updateQuery = updateQuery.eq('school_id', effectiveSchoolId);
      }

      const { error: updateError } = await updateQuery;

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
      body: JSON.stringify({ school_id: effectiveSchoolId }),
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
 * Unified Realtime Subscription (Scoped by schoolId when provided)
 * Handles Supabase Realtime or Server-Sent Events (SSE) with auto-reconnect
 */
export function subscribeToAnnouncements(
  onUpdate: (announcement: Announcement | null) => void,
  onStatusChange: (status: ConnectionStatus) => void,
  schoolId?: string | null
): () => void {
  const supabase = getSupabaseClient();

  if (supabase) {
    onStatusChange('connecting');
    const channelName = `announcements-realtime-${schoolId || 'default'}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        async (payload) => {
          const changed = (payload.new || payload.old) as Partial<Announcement> | undefined;
          if (schoolId && changed?.school_id && changed.school_id !== schoolId) {
            return;
          }
          try {
            const active = await fetchActiveAnnouncement(schoolId);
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
      const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
      eventSource = new EventSource(`/api/announcements/stream${qs}`);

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
  const normalizedEmail = email.trim().toLowerCase();
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (authError || !authData.user || !authData.session) {
        return { success: false, error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' };
      }

      // Fetch the role and active state from public.profiles table
      const { data: profile, error: profError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', authData.user.id)
        .maybeSingle();

      if (profError || !profile) {
        return {
          success: false,
          error: 'لم يتم العثور على ملف تعريف معتمد لهذا الحساب في قاعدة البيانات. تأكد من ربط حسابك في جدول profiles.',
        };
      }

      if (!profile.is_active) {
        await supabase.auth.signOut().catch(() => {});
        return {
          success: false,
          error: 'تم تعطيل هذا الحساب من قِبل إدارة المدرسة، يرجى مراجعة المشرف الإداري.',
        };
      }

      const staffUser: StaffUser = {
        id: profile.user_id,
        name: profile.full_name,
        role: profile.role,
        email: authData.user.email || normalizedEmail,
        must_change_password: Boolean(profile.must_change_password),
        is_active: Boolean(profile.is_active),
        school_id: profile.school_id ?? null,
        is_super_admin: Boolean(profile.is_super_admin),
      };

      saveStaffSession(authData.session.access_token, staffUser);
      return { success: true, user: staffUser };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message || 'حدث خطأ أثناء تسجيل الدخول' };
    }
  }

  // Fallback to Express backend if Supabase client is not directly configured in browser
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizedEmail, password }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'بيانات الدخول غير صحيحة' };
    }

    saveStaffSession(json.token, json.user);
    return { success: true, user: json.user };
  } catch {
    return { success: false, error: 'تعذر الاتصال بقاعدة البيانات أو الخادم' };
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
  const supabase = getSupabaseClient();
  const storedUser = getStoredStaffUser();
  const userEmail = (email || storedUser?.email || '').trim().toLowerCase();
  const cleanCurrentPassword = currentPassword.trim();
  const cleanNewPassword = newPassword.trim();

  if (supabase) {
    try {
      // 1. Verify current password authenticity
      if (userEmail) {
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: userEmail,
          password: cleanCurrentPassword,
        });
        if (verifyErr) {
          return {
            success: false,
            error: 'كلمة المرور الحالية غير صحيحة، تأكد من كتابة كلمة المرور المؤقتة كما هي دون مسافات زائدة',
          };
        }
      }

      // 2. Update to new password
      const { data: updatedAuth, error: updateErr } = await supabase.auth.updateUser({
        password: cleanNewPassword,
      });

      if (updateErr) {
        return { success: false, error: updateErr.message || 'فشل تحديث كلمة المرور' };
      }

      const activeUserId = updatedAuth?.user?.id || storedUser?.id;

      // Persist client-side completion immediately so background session check NEVER reverts
      if (typeof window !== 'undefined') {
        if (activeUserId) {
          localStorage.setItem(`dismissal_pwd_completed_${activeUserId}`, 'true');
          sessionStorage.setItem(`dismissal_pwd_completed_${activeUserId}`, 'true');
        }
        if (userEmail) {
          localStorage.setItem(`dismissal_pwd_completed_${userEmail}`, 'true');
          sessionStorage.setItem(`dismissal_pwd_completed_${userEmail}`, 'true');
        }
      }

      // Also set metadata on the auth user directly
      try {
        await supabase.auth.updateUser({
          data: { must_change_password: false },
        });
      } catch {
        // ignore
      }

      // 3. Mark must_change_password = false in profiles table
      try {
        await supabase.rpc('complete_password_change');
      } catch {
        // ignore
      }
      if (activeUserId) {
        try {
          await supabase
            .from('profiles')
            .update({ must_change_password: false, updated_at: new Date().toISOString() })
            .eq('user_id', activeUserId);
        } catch {
          // ignore
        }
      }

      // Re-sign in or refresh session to get a fresh access token with the updated password
      let freshToken = getStoredStaffToken() || 'token';
      try {
        const { data: refreshedSession } = await supabase.auth.signInWithPassword({
          email: userEmail,
          password: cleanNewPassword,
        });
        if (refreshedSession?.session?.access_token) {
          freshToken = refreshedSession.session.access_token;
        }
      } catch {
        // fallback
      }

      // Also call server backend if reachable to ensure profile must_change_password is synchronized
      try {
        await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${freshToken}`,
          },
          body: JSON.stringify({
            current_password: cleanNewPassword, // Note: password was already changed to cleanNewPassword in auth
            new_password: cleanNewPassword,
            email: userEmail,
          }),
        }).catch(() => {});
      } catch {
        // non-blocking
      }

      const updatedUser: StaffUser = {
        ...(storedUser || {
          id: activeUserId || 'id',
          name: 'الكادر',
          role: 'sender',
          email: userEmail,
          is_active: true,
        }),
        must_change_password: false,
      };

      saveStaffSession(freshToken, updatedUser);
      return { success: true, user: updatedUser };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message || 'حدث خطأ أثناء تغيير كلمة المرور' };
    }
  }

  // Fallback to Express backend
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        current_password: cleanCurrentPassword,
        new_password: cleanNewPassword,
        email: userEmail,
      }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'فشل تغيير كلمة المرور' };
    }

    if (json.user) {
      const updatedUser: StaffUser = {
        ...(storedUser || {}),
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
 * Fetch all senders (Admin only, optionally filtered by schoolId)
 */
export async function fetchSenders(schoolId?: string | null): Promise<{ senders: SenderAccount[]; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      let query = supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (schoolId) {
        query = query.eq('school_id', schoolId);
      }

      const { data, error } = await query;

      if (!error && data) {
        const schoolNameMap = new Map<string, string>();
        try {
          const { data: schoolsList } = await supabase.from('schools').select('id, name');
          schoolsList?.forEach((s: { id: string; name: string }) => schoolNameMap.set(s.id, s.name));
        } catch {
          // ignore if schools table not created yet
        }

        const senders: SenderAccount[] = data.map((p) => ({
          id: p.user_id,
          name: p.full_name,
          email: p.email || p.user_id,
          role: p.role,
          is_active: p.is_active,
          must_change_password: p.must_change_password,
          school_id: p.school_id ?? null,
          school_name: p.school_id ? schoolNameMap.get(p.school_id) || null : null,
          is_super_admin: Boolean(p.is_super_admin),
          created_at: p.created_at,
        }));
        return { senders };
      }
    } catch {
      // fallback
    }
  }

  const token = getStoredStaffToken();
  try {
    const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
    const res = await fetch(`/api/admin/senders${qs}`, {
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
 * Create a new sender or school admin account (Admin only)
 * Supports direct Supabase client execution on Vercel without backend server
 */
export async function createSender(data: {
  name: string;
  email: string;
  temp_password: string;
  is_active: boolean;
  role?: 'admin' | 'sender';
  school_id?: string | null;
}): Promise<{ success: boolean; sender?: SenderAccount; error?: string }> {
  const normalizedEmail = data.email.trim().toLowerCase();
  const trimmedName = data.name.trim();
  const storedUser = getStoredStaffUser();
  const targetSchoolId = data.school_id ?? storedUser?.school_id ?? null;

  // 1. Try direct Supabase execution (works on Vercel without Node.js backend)
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { url, key } = getSupabaseCredentials();
      const ephemeralClient = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: signUpData, error: signUpErr } = await ephemeralClient.auth.signUp({
        email: normalizedEmail,
        password: data.temp_password,
        options: {
          data: {
            full_name: trimmedName,
          },
        },
      });

      if (signUpErr) {
        if (signUpErr.message?.toLowerCase().includes('already registered')) {
          return { success: false, error: 'هذا البريد الإلكتروني مسجل مسبقاً في النظام' };
        }
        return { success: false, error: signUpErr.message || 'تعذر إنشاء الحساب في Supabase' };
      }

      if (!signUpData.user) {
        return { success: false, error: 'تعذر إنشاء حساب المستخدم في نظام المصادقة' };
      }

      const newUserId = signUpData.user.id;

      const profilePayload: Record<string, unknown> = {
        user_id: newUserId,
        full_name: trimmedName,
        email: normalizedEmail,
        role: data.role || 'sender',
        is_active: data.is_active ?? true,
        must_change_password: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (targetSchoolId) {
        profilePayload.school_id = targetSchoolId;
      }

      const { data: newProfile, error: profErr } = await supabase
        .from('profiles')
        .upsert(profilePayload, { onConflict: 'user_id' })
        .select()
        .single();

      if (profErr) {
        return { success: false, error: profErr.message || 'تعذر إنشاء الملف التعريفي في جدول profiles' };
      }

      const newSender: SenderAccount = {
        id: newProfile.user_id,
        name: newProfile.full_name,
        email: newProfile.email || normalizedEmail,
        role: newProfile.role,
        is_active: newProfile.is_active,
        must_change_password: true,
        school_id: newProfile.school_id ?? targetSchoolId,
        created_at: newProfile.created_at,
      };

      return { success: true, sender: newSender };
    } catch (e: unknown) {
      const err = e as { message?: string };
      console.warn('Direct Supabase createSender notice, attempting backend API fallback:', err);
    }
  }

  // 2. Fallback to Express backend if hosted as full-stack server
  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/admin/senders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        ...data,
        email: normalizedEmail,
        name: trimmedName,
        school_id: targetSchoolId,
      }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر إنشاء حساب المرسل' };
    }

    return { success: true, sender: json.sender };
  } catch {
    return { success: false, error: 'فشل الاتصال بقاعدة البيانات أو الخادم لإنشاء الحساب' };
  }
}

/**
 * Toggle sender status active/inactive (Admin only)
 */
export async function toggleSenderStatus(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; sender?: SenderAccount; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('user_id', id)
        .select()
        .single();

      if (error) {
        return { success: false, error: error.message || 'تعذر تعديل حالة المرسل' };
      }

      return {
        success: true,
        sender: {
          id: data.user_id,
          name: data.full_name,
          email: data.user_id,
          role: data.role,
          is_active: data.is_active,
          must_change_password: data.must_change_password,
          created_at: data.created_at,
        },
      };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message };
    }
  }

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
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error: rpcErr } = await supabase.rpc('admin_reset_sender_password', {
        target_user_id: id,
        new_password: tempPassword,
      });

      if (!rpcErr) {
        return {
          success: true,
          message: 'تم إعادة تعيين كلمة المرور بنجاح، ويُلزم المرسل بتغييرها فور الدخول.',
        };
      }
    } catch {
      // fallback to backend
    }
  }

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

    return { success: true, message: json.message || 'تمت إعادة تعيين كلمة المرور بنجاح' };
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
  const trimmed = name.trim();
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: trimmed, updated_at: new Date().toISOString() })
        .eq('user_id', id);

      if (error) {
        return { success: false, error: error.message || 'تعذر تعديل اسم المرسل' };
      }

      return { success: true, name: trimmed };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message };
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/admin/senders/${id}/name`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ name: trimmed }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر تعديل اسم المرسل' };
    }

    return { success: true, name: json.sender?.name || trimmed };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لتعديل الاسم' };
  }
}

/**
 * Transfer a sender / school admin to another school (Super Admin only)
 */
export async function updateSenderSchool(
  id: string,
  schoolId: string
): Promise<{ success: boolean; school_id?: string; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ school_id: schoolId, updated_at: new Date().toISOString() })
        .eq('user_id', id);

      if (error) {
        return { success: false, error: error.message || 'تعذر تحويل الحساب للمدرسة الجديدة' };
      }

      return { success: true, school_id: schoolId };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message || 'تعذر تحويل المدرسة' };
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/admin/senders/${id}/school`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ school_id: schoolId }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر نقل الحساب للمدرسة الجديدة' };
    }

    return { success: true, school_id: json.sender?.school_id || schoolId };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لنقل الحساب' };
  }
}

/**
 * Compress and upload a school logo image.
 * Tries Supabase Storage (`school-logos` bucket) first; falls back gracefully to a compact Data URL
 * so logo selection always works even before Storage policies are manually configured.
 */
export async function uploadSchoolLogo(
  file: File,
  schoolSlug?: string
): Promise<{ success: boolean; logoUrl?: string; error?: string }> {
  if (!file.type.startsWith('image/')) {
    return { success: false, error: 'الرجاء اختيار ملف صورة صالح (PNG, JPG, WebP, SVG)' };
  }

  if (file.size > 5 * 1024 * 1024) {
    return { success: false, error: 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت' };
  }

  try {
    const { blob, dataUrl } = await new Promise<{ blob: Blob; dataUrl: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 256;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const outDataUrl = canvas.toDataURL('image/png');
          canvas.toBlob(
            (b) => {
              if (b) {
                resolve({ blob: b, dataUrl: outDataUrl });
              } else {
                resolve({ blob: file, dataUrl: outDataUrl });
              }
            },
            'image/png',
            0.9
          );
        };
        img.onerror = () => reject(new Error('تعذر قراءة الصورة'));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(new Error('تعذر تحميل الملف'));
      reader.readAsDataURL(file);
    });

    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const safeSlug = (schoolSlug || 'school').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
        const filePath = `${safeSlug}-${Date.now()}.png`;
        const { error: uploadErr } = await supabase.storage
          .from('school-logos')
          .upload(filePath, blob, {
            contentType: 'image/png',
            upsert: true,
          });

        if (!uploadErr) {
          const { data: pub } = supabase.storage.from('school-logos').getPublicUrl(filePath);
          if (pub?.publicUrl) {
            return { success: true, logoUrl: pub.publicUrl };
          }
        }
      } catch {
        // Fallback to compact dataUrl
      }
    }

    return { success: true, logoUrl: dataUrl };
  } catch (e: unknown) {
    const err = e as { message?: string };
    return { success: false, error: err.message || 'تعذر معالجة صورة الشعار' };
  }
}

/**
 * Fetch an active school by its public slug (for /s/:slug)
 */
export async function fetchSchoolBySlug(slug: string): Promise<{ school: SchoolRecord | null; error?: string }> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return { school: null, error: 'رابط المدرسة غير صالح' };

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('schools')
        .select('*')
        .eq('slug', cleanSlug)
        .maybeSingle();

      if (!error && data) {
        if (!data.is_active) {
          return { school: null, error: 'صفحة هذه المدرسة معطلة حالياً من قِبل الإدارة' };
        }
        return { school: data as SchoolRecord };
      }
    } catch {
      // fallback
    }
  }

  try {
    const res = await fetch(`/api/schools/by-slug/${encodeURIComponent(cleanSlug)}`);
    const json = await res.json();
    if (!res.ok) {
      return { school: null, error: json.error || 'لم يتم العثور على المدرسة' };
    }
    return { school: json.school || null };
  } catch {
    return { school: null, error: 'تعذر تحميل بيانات المدرسة' };
  }
}

/**
 * Fetch all schools (Super Admin sees all; School Admin sees own school)
 */
export async function fetchAllSchools(): Promise<{ schools: SchoolRecord[]; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('schools')
        .select('*')
        .order('created_at', { ascending: true });

      if (!error && data) {
        return { schools: data as SchoolRecord[] };
      }
    } catch {
      // fallback
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/schools', {
      headers: {
        'Accept': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });
    const json = await res.json();
    if (!res.ok) {
      return { schools: [], error: json.error || 'تعذر جلب قائمة المدارس' };
    }
    return { schools: json.schools || [] };
  } catch {
    return { schools: [], error: 'فشل الاتصال بالخادم لجلب المدارس' };
  }
}

/**
 * Create a new school (Super Admin only)
 */
export async function createSchool(data: {
  name: string;
  slug: string;
  sub_title?: string;
  logo_url?: string | null;
  gates?: string[];
  is_active?: boolean;
}): Promise<{ success: boolean; school?: SchoolRecord; error?: string }> {
  const cleanSlug = data.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleanSlug || cleanSlug.length < 2) {
    return { success: false, error: 'الرابط المختصر للمدرسة يجب أن يكون بالإنجليزية (حرفين على الأقل)' };
  }

  const defaultGates = [
    'البوابة الرئيسية',
    'البوابة رقم 2 (الساحة الشرقية)',
    'بوابة مسار الحافلات',
  ];

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data: created, error } = await supabase
        .from('schools')
        .insert({
          name: data.name.trim(),
          slug: cleanSlug,
          sub_title: data.sub_title?.trim() || 'نظام متابعة انصراف الطلاب المباشر',
          logo_url: data.logo_url || null,
          gates: data.gates && data.gates.length > 0 ? data.gates : defaultGates,
          is_active: data.is_active ?? true,
        })
        .select()
        .single();

      if (!error && created) {
        return { success: true, school: created as SchoolRecord };
      }
      if (error?.code === '23505') {
        return { success: false, error: 'هذا الرابط المختصر مستخدم بالفعل لمدرسة أخرى' };
      }
    } catch {
      // fallback
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/schools', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...data, slug: cleanSlug }),
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر إنشاء المدرسة' };
    }
    return { success: true, school: json.school };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لإنشاء المدرسة' };
  }
}

/**
 * Update a school's settings or logo
 */
export async function updateSchool(
  id: string,
  data: Partial<Pick<SchoolRecord, 'name' | 'slug' | 'sub_title' | 'logo_url' | 'gates' | 'is_active'>>
): Promise<{ success: boolean; school?: SchoolRecord; error?: string }> {
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (data.name !== undefined) updates.name = data.name.trim();
  if (data.sub_title !== undefined) updates.sub_title = data.sub_title.trim();
  if (data.logo_url !== undefined) updates.logo_url = data.logo_url || null;
  if (data.gates !== undefined) updates.gates = data.gates.map((g) => g.trim()).filter(Boolean);
  if (data.is_active !== undefined) updates.is_active = data.is_active;
  if (data.slug !== undefined) {
    const cleanSlug = data.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (cleanSlug.length >= 2) updates.slug = cleanSlug;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data: updated, error } = await supabase
        .from('schools')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (!error && updated) {
        return { success: true, school: updated as SchoolRecord };
      }
      if (error?.code === '23505') {
        return { success: false, error: 'هذا الرابط المختصر مستخدم بالفعل لمدرسة أخرى' };
      }
    } catch {
      // fallback
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/schools/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(updates),
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر تحديث بيانات المدرسة' };
    }
    return { success: true, school: json.school };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لتحديث المدرسة' };
  }
}

/**
 * Delete a school (Super Admin only, cannot delete main)
 */
export async function deleteSchool(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error } = await supabase.from('schools').delete().eq('id', id);
      if (!error) return { success: true };
    } catch {
      // fallback
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch(`/api/schools/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
    });
    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر حذف المدرسة' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'فشل الاتصال بالخادم لحذف المدرسة' };
  }
}

/**
 * Fetch school info and gates (supports schools table + legacy settings fallback)
 */
export async function fetchSchoolInfo(options?: {
  schoolId?: string | null;
  slug?: string | null;
}): Promise<SchoolInfo> {
  const defaultInfo: SchoolInfo = {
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

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      let schoolQuery = supabase.from('schools').select('*');
      if (options?.schoolId) {
        schoolQuery = schoolQuery.eq('id', options.schoolId);
      } else if (options?.slug) {
        schoolQuery = schoolQuery.eq('slug', options.slug.trim().toLowerCase());
      } else {
        schoolQuery = schoolQuery.eq('slug', 'main');
      }

      const { data: schoolRow, error: schoolErr } = await schoolQuery.maybeSingle();
      if (!schoolErr && schoolRow) {
        return {
          id: schoolRow.id,
          slug: schoolRow.slug,
          name: schoolRow.name || defaultInfo.name,
          subTitle: schoolRow.sub_title || defaultInfo.subTitle,
          logoUrl: schoolRow.logo_url || null,
          gates: Array.isArray(schoolRow.gates) && schoolRow.gates.length > 0 ? schoolRow.gates : defaultInfo.gates,
        };
      }
    } catch {
      // Fallback to settings table if schools table doesn't exist yet
    }

    if (!options?.slug && !options?.schoolId) {
      try {
        const { data, error } = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'school_info')
          .maybeSingle();

        if (!error && data?.value) {
          return {
            name: data.value.name || defaultInfo.name,
            subTitle: data.value.subTitle || defaultInfo.subTitle,
            logoUrl: data.value.logoUrl || null,
            gates: Array.isArray(data.value.gates) && data.value.gates.length > 0 ? data.value.gates : defaultInfo.gates,
          };
        }
      } catch {
        // fallback
      }
    }
  }

  try {
    const params = new URLSearchParams();
    if (options?.schoolId) params.set('schoolId', options.schoolId);
    if (options?.slug) params.set('slug', options.slug);
    const qs = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(`/api/school-info${qs}`);
    if (res.ok) {
      const data = await res.json();
      return {
        id: data.id,
        slug: data.slug,
        name: data.name || defaultInfo.name,
        subTitle: data.subTitle || defaultInfo.subTitle,
        logoUrl: data.logoUrl || null,
        gates: Array.isArray(data.gates) && data.gates.length > 0 ? data.gates : defaultInfo.gates,
      };
    }
    return defaultInfo;
  } catch {
    return defaultInfo;
  }
}

/**
 * Update school info, logo, and gates (Admin only)
 */
export async function updateSchoolInfo(data: {
  name?: string;
  subTitle?: string;
  logoUrl?: string | null;
  gates?: string[];
  schoolId?: string | null;
}): Promise<{ success: boolean; schoolInfo?: SchoolInfo; error?: string }> {
  const storedUser = getStoredStaffUser();
  const targetSchoolId = data.schoolId ?? storedUser?.school_id ?? null;

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      if (targetSchoolId) {
        const updates: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (data.name !== undefined && data.name.trim()) updates.name = data.name.trim();
        if (data.subTitle !== undefined && data.subTitle.trim()) updates.sub_title = data.subTitle.trim();
        if (data.logoUrl !== undefined) updates.logo_url = data.logoUrl || null;
        if (Array.isArray(data.gates)) updates.gates = data.gates.map((g) => g.trim()).filter(Boolean);

        const { data: updatedSchool, error: schoolErr } = await supabase
          .from('schools')
          .update(updates)
          .eq('id', targetSchoolId)
          .select()
          .maybeSingle();

        if (!schoolErr && updatedSchool) {
          return {
            success: true,
            schoolInfo: {
              id: updatedSchool.id,
              slug: updatedSchool.slug,
              name: updatedSchool.name,
              subTitle: updatedSchool.sub_title,
              logoUrl: updatedSchool.logo_url || null,
              gates: updatedSchool.gates,
            },
          };
        }
      }

      const current = await fetchSchoolInfo({ schoolId: targetSchoolId });
      const updated = {
        name: data.name && data.name.trim() ? data.name.trim() : current.name,
        subTitle: data.subTitle && data.subTitle.trim() ? data.subTitle.trim() : current.subTitle,
        logoUrl: data.logoUrl !== undefined ? data.logoUrl : current.logoUrl || null,
        gates: Array.isArray(data.gates) ? data.gates.map((g) => g.trim()).filter(Boolean) : current.gates,
      };

      const { error } = await supabase
        .from('settings')
        .upsert({
          key: 'school_info',
          value: updated,
          updated_at: new Date().toISOString(),
        });

      if (error) {
        return { success: false, error: error.message || 'تعذر حفظ إعدادات المدرسة' };
      }
      return { success: true, schoolInfo: updated };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message || 'حدث خطأ أثناء حفظ الإعدادات' };
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/school-info', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...data, schoolId: targetSchoolId }),
    });

    const json = await res.json();
    if (!res.ok) {
      return { success: false, error: json.error || 'تعذر تحديث إعدادات المدرسة' };
    }

    return { success: true, schoolInfo: json.schoolInfo };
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

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData?.session?.user) {
        const stored = getStoredStaffUser();
        if (stored) return { isValid: true, user: stored };
        clearStaffSession();
        return { isValid: false };
      }

      const { data: profile, error: profError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', sessionData.session.user.id)
        .maybeSingle();

      if (profError || !profile) {
        const stored = getStoredStaffUser();
        if (stored) return { isValid: true, user: stored };
        return { isValid: false };
      }

      if (!profile.is_active) {
        await supabase.auth.signOut().catch(() => {});
        clearStaffSession();
        return { isValid: false, error: 'تم تعطيل هذا الحساب' };
      }

      const isLocallyCompleted =
        (sessionData?.session?.user?.id && (
          localStorage.getItem(`dismissal_pwd_completed_${sessionData.session.user.id}`) === 'true' ||
          sessionStorage.getItem(`dismissal_pwd_completed_${sessionData.session.user.id}`) === 'true'
        )) ||
        (sessionData?.session?.user?.email && (
          localStorage.getItem(`dismissal_pwd_completed_${sessionData.session.user.email.toLowerCase()}`) === 'true' ||
          sessionStorage.getItem(`dismissal_pwd_completed_${sessionData.session.user.email.toLowerCase()}`) === 'true'
        )) ||
        (sessionData?.session?.user?.user_metadata?.must_change_password === false);

      const storedUser = getStoredStaffUser();
      const alreadyChanged = isLocallyCompleted || (storedUser?.must_change_password === false);
      const mustChange = alreadyChanged ? false : Boolean(profile.must_change_password);

      const updatedUser: StaffUser = {
        id: profile.user_id,
        name: profile.full_name,
        role: profile.role,
        email: sessionData.session.user.email || '',
        must_change_password: mustChange,
        is_active: Boolean(profile.is_active),
        school_id: profile.school_id ?? null,
        is_super_admin: Boolean(profile.is_super_admin),
      };

      saveStaffSession(sessionData.session.access_token, updatedUser);
      return { isValid: true, user: updatedUser };
    } catch {
      const stored = getStoredStaffUser();
      return { isValid: Boolean(stored), user: stored || undefined };
    }
  }

  // Fallback to Express backend if Supabase client not directly configured
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${token}` },
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        clearStaffSession();
        return { isValid: false };
      }
      // If 404 (e.g. running on Vercel without express), keep stored session
      const stored = getStoredStaffUser();
      return { isValid: Boolean(stored), user: stored || undefined };
    }
    const json = await res.json();
    return { isValid: true, user: json.user };
  } catch {
    const stored = getStoredStaffUser();
    return { isValid: Boolean(stored), user: stored || undefined };
  }
}

/**
 * Delete a sender account (Admin only)
 */
export async function deleteSender(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error } = await supabase.from('profiles').delete().eq('user_id', id);
      if (error) {
        return { success: false, error: error.message || 'تعذر حذف المرسل' };
      }
      return { success: true };
    } catch (e: unknown) {
      const err = e as { message?: string };
      return { success: false, error: err.message };
    }
  }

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

/**
 * Fetch customizable quick announcements per school (Supabase settings -> localStorage -> defaults)
 */
export async function fetchQuickAnnouncements(schoolId?: string | null): Promise<QuickAnnouncementItem[]> {
  const settingsKey = schoolId ? `quick_announcements:${schoolId}` : 'quick_announcements';
  const localKey = `nidaa_quick_announcements_${schoolId || 'default'}`;

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('settings')
        .select('value')
        .eq('key', settingsKey)
        .maybeSingle();

      if (!error && Array.isArray(data?.value) && data.value.length > 0) {
        if (typeof window !== 'undefined') {
          localStorage.setItem(localKey, JSON.stringify(data.value));
        }
        return data.value as QuickAnnouncementItem[];
      }
    } catch {
      // fallback
    }
  } else {
    const token = getStoredStaffToken();
    try {
      const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
      const res = await fetch(`/api/quick-announcements${qs}`, {
        headers: {
          'Accept': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.items) && json.items.length > 0) {
          if (typeof window !== 'undefined') {
            localStorage.setItem(localKey, JSON.stringify(json.items));
          }
          return json.items as QuickAnnouncementItem[];
        }
      }
    } catch {
      // fallback
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(localKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as QuickAnnouncementItem[];
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return QUICK_ANNOUNCEMENTS;
}

/**
 * Save customizable quick announcements per school (persists to DB when authorized + localStorage)
 */
export async function saveQuickAnnouncements(
  items: QuickAnnouncementItem[],
  schoolId?: string | null
): Promise<{ success: boolean; items: QuickAnnouncementItem[]; savedToDb: boolean }> {
  const settingsKey = schoolId ? `quick_announcements:${schoolId}` : 'quick_announcements';
  const localKey = `nidaa_quick_announcements_${schoolId || 'default'}`;

  if (typeof window !== 'undefined') {
    localStorage.setItem(localKey, JSON.stringify(items));
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { error } = await supabase
        .from('settings')
        .upsert({
          key: settingsKey,
          value: items,
          updated_at: new Date().toISOString(),
        });

      if (!error) {
        return { success: true, items, savedToDb: true };
      }
    } catch {
      // fall through to Express or localStorage
    }
  }

  const token = getStoredStaffToken();
  try {
    const res = await fetch('/api/quick-announcements', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ items, schoolId }),
    });
    if (res.ok) {
      return { success: true, items, savedToDb: true };
    }
  } catch {
    // localStorage already saved
  }

  return { success: true, items, savedToDb: false };
}
