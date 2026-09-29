import { createClient } from '@supabase/supabase-js';
import { Announcement, AnnouncementType, ConnectionStatus, StaffUser, SenderAccount, UserRole, SchoolInfo } from '../types/announcement';
import { getSupabaseClient, getSupabaseCredentials } from './supabase';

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
 * Fetch all senders (Admin only)
 */
export async function fetchSenders(): Promise<{ senders: SenderAccount[]; error?: string }> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        const senders: SenderAccount[] = data.map((p) => ({
          id: p.user_id,
          name: p.full_name,
          email: p.user_id,
          role: p.role,
          is_active: p.is_active,
          must_change_password: p.must_change_password,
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
 * Supports direct Supabase client execution on Vercel without backend server
 */
export async function createSender(data: {
  name: string;
  email: string;
  temp_password: string;
  is_active: boolean;
  role?: 'admin' | 'sender';
}): Promise<{ success: boolean; sender?: SenderAccount; error?: string }> {
  const normalizedEmail = data.email.trim().toLowerCase();
  const trimmedName = data.name.trim();

  // 1. Try direct Supabase execution (works on Vercel without Node.js backend)
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { url, key } = getSupabaseCredentials();
      // Ephemeral client without persisting session so admin's session remains untouched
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

      // Insert profile record using admin client
      const { data: newProfile, error: profErr } = await supabase
        .from('profiles')
        .upsert(
          {
            user_id: newUserId,
            full_name: trimmedName,
            email: normalizedEmail,
            role: data.role || 'sender',
            is_active: data.is_active ?? true,
            must_change_password: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        )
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

  const supabase = getSupabaseClient();
  if (supabase) {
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
          gates: Array.isArray(data.value.gates) && data.value.gates.length > 0 ? data.value.gates : defaultInfo.gates,
        };
      }
    } catch {
      // fallback
    }
  }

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
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const current = await fetchSchoolInfo();
      const updated = {
        name: data.name && data.name.trim() ? data.name.trim() : current.name,
        subTitle: data.subTitle && data.subTitle.trim() ? data.subTitle.trim() : current.subTitle,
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
      return { success: true };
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

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData?.session?.user) {
        // If session is temporarily empty, check stored session before clearing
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
