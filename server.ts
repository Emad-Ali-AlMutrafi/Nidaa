import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

// ==============================================================================
// 1. Supabase Initialization (Server-Side ONLY)
// SUPABASE_SERVICE_ROLE_KEY is strictly kept on the server and NEVER sent to the client
// ==============================================================================
const supabaseUrl =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  '';

const supabaseAnonKey =
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';

const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let supabaseClient: SupabaseClient | null = null;
let supabaseAdmin: SupabaseClient | null = null;

if (supabaseUrl && supabaseAnonKey) {
  try {
    supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
    });
  } catch (err) {
    console.error('Failed to init public Supabase client:', err);
  }
}

if (supabaseUrl && supabaseServiceRoleKey) {
  try {
    supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch (err) {
    console.error('Failed to init Supabase Admin client:', err);
  }
}

// Ensure Supabase backend is configured (Fail-Closed)
function assertSupabaseConfigured(res: Response): boolean {
  if (!supabaseUrl || !supabaseAdmin || !supabaseClient) {
    res.status(503).json({
      error: 'خدمة Supabase غير مهيأة أو غير متوفرة في بيئة الخادم. يرجى ضبط المتغيرات البيئية.',
    });
    return false;
  }
  return true;
}

// ==============================================================================
// 2. Types
// ==============================================================================
export type UserRole = 'admin' | 'sender';

export interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
}

export interface Announcement {
  id: string;
  message: string;
  type: 'START' | 'WAIT' | 'PAUSED' | 'GATE' | 'INFO' | 'ENDED';
  is_active: boolean;
  created_at: string;
  created_by?: string | null;
  gate_name?: string | null;
}

// ==============================================================================
// 3. Server-Side Security Middleware
// Enforces: Authentication, Role, is_active, and must_change_password
// ==============================================================================
interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
  profile?: Profile;
}

async function resolveUserAndProfile(token: string): Promise<{ user: { id: string; email: string }; profile: Profile } | null> {
  if (!supabaseAdmin) return null;

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) return null;

    const { data: dbProfile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('user_id', data.user.id)
      .single();

    if (profileError || !dbProfile) return null;

    return {
      user: { id: data.user.id, email: data.user.email || '' },
      profile: dbProfile as Profile,
    };
  } catch {
    return null;
  }
}

async function requireActiveStaff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!assertSupabaseConfigured(res)) return;

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'يجب تسجيل الدخول أولاً' });
  }

  const token = authHeader.substring(7).trim();
  const resolved = await resolveUserAndProfile(token);

  if (!resolved) {
    return res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية، يرجى إعادة تسجيل الدخول' });
  }

  // Account active status enforcement
  if (!resolved.profile.is_active) {
    return res.status(403).json({
      error: 'تم تعطيل هذا الحساب من قِبل إدارة المدرسة، يرجى مراجعة المشرف الإداري.',
    });
  }

  req.user = resolved.user;
  req.profile = resolved.profile;
  next();
}

function requirePasswordChanged(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.profile?.must_change_password) {
    return res.status(403).json({
      error: 'يجب تغيير كلمة المرور المؤقتة قبل تنفيذ أي عمليات على النظام.',
      must_change_password: true,
    });
  }
  next();
}

function requireAdminRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.profile?.role !== 'admin') {
    return res.status(403).json({
      error: 'غير مصرح لك، صلاحيات المشرف الإداري (Admin) مطلوبة لتنفيذ هذا الإجراء.',
    });
  }
  next();
}

// ==============================================================================
// 4. Real-time Server-Sent Events (SSE) Stream
// ==============================================================================
const sseClients = new Set<Response>();

function broadcastAnnouncement(announcement: Announcement | null) {
  const payload = JSON.stringify({ announcement });
  const message = `event: announcement_update\ndata: ${payload}\n\n`;

  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Relay Supabase realtime updates to SSE clients if Supabase Admin client is available
if (supabaseAdmin) {
  try {
    supabaseAdmin
      .channel('server_announcements_relay')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        async () => {
          if (!supabaseAdmin) return;
          const { data } = await supabaseAdmin
            .from('announcements')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          broadcastAnnouncement(data || null);
        }
      )
      .subscribe();
  } catch (e) {
    console.warn('Realtime channel subscription note:', e);
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000);

// ==============================================================================
// 5. Authentication Endpoints (Fail-Closed, Supabase Auth Only)
// ==============================================================================
app.post('/api/auth/login', async (req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'الرجاء إدخال البريد الإلكتروني وكلمة المرور' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  try {
    const { data: authData, error: authError } = await supabaseClient!.auth.signInWithPassword({
      email: normalizedEmail,
      password: String(password),
    });

    if (authError || !authData.user || !authData.session) {
      return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
    }

    const { data: dbProfile, error: profileError } = await supabaseAdmin!
      .from('profiles')
      .select('*')
      .eq('user_id', authData.user.id)
      .single();

    if (profileError || !dbProfile) {
      return res.status(403).json({ error: 'لم يتم العثور على ملف تعريف معتمد لهذا الحساب' });
    }

    const profile = dbProfile as Profile;

    if (!profile.is_active) {
      await supabaseAdmin!.auth.admin.signOut(authData.session.access_token).catch(() => {});
      return res.status(403).json({
        error: 'تم تعطيل هذا الحساب من قِبل إدارة المدرسة، يرجى مراجعة المشرف الإداري.',
      });
    }

    return res.json({
      success: true,
      token: authData.session.access_token,
      user: {
        id: profile.user_id,
        name: profile.full_name,
        role: profile.role,
        email: authData.user.email,
        is_active: profile.is_active,
        must_change_password: profile.must_change_password,
      },
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء تسجيل الدخول' });
  }
});

app.post('/api/auth/change-password', async (req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  const { current_password, new_password, email } = req.body;

  if (!current_password || !new_password) {
    return res.status(400).json({ error: 'الرجاء إدخال كلمة المرور الحالية والجديدة' });
  }

  const cleanCurrent = String(current_password).trim();
  const cleanNew = String(new_password).trim();

  if (cleanNew.length < 6) {
    return res.status(400).json({ error: 'كلمة المرور الجديدة يجب ألا تقل عن 6 خانات' });
  }

  if (cleanCurrent === cleanNew) {
    return res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون مختلفة عن كلمة المرور الحالية' });
  }

  try {
    let targetUserId = '';
    let targetEmail = '';
    let targetProfile: Profile | null = null;

    // Check if Bearer token is provided
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const resolved = await resolveUserAndProfile(token);
      if (resolved) {
        targetUserId = resolved.user.id;
        targetEmail = resolved.user.email;
        targetProfile = resolved.profile;
      }
    }

    // If no valid session from token, authenticate via email + current_password
    if (!targetUserId) {
      const emailToVerify = String(email || '').trim().toLowerCase();
      if (!emailToVerify) {
        return res.status(401).json({ error: 'الرجاء تزويد البريد الإلكتروني لتأكيد الهوية' });
      }

      const { data: authData, error: signInErr } = await supabaseClient!.auth.signInWithPassword({
        email: emailToVerify,
        password: cleanCurrent,
      });

      if (signInErr || !authData.user) {
        return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة، يرجى التأكد من كلمة المرور المؤقتة' });
      }

      targetUserId = authData.user.id;
      targetEmail = authData.user.email || emailToVerify;

      const { data: dbProfile, error: profErr } = await supabaseAdmin!
        .from('profiles')
        .select('*')
        .eq('user_id', targetUserId)
        .maybeSingle();

      if (profErr || !dbProfile) {
        return res.status(404).json({ error: 'تعذر العثور على ملف تعريف المستخدم' });
      }

      targetProfile = dbProfile as Profile;
    } else {
      // Token was valid, verify that current_password is valid for this user
      const { error: verifyErr } = await supabaseClient!.auth.signInWithPassword({
        email: targetEmail,
        password: cleanCurrent,
      });

      if (verifyErr) {
        return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
      }
    }

    if (!targetProfile) {
      return res.status(404).json({ error: 'تعذر العثور على ملف تعريف المستخدم' });
    }

    if (!targetProfile.is_active) {
      return res.status(403).json({ error: 'تم تعطيل هذا الحساب من قِبل إدارة المدرسة، يرجى مراجعة المشرف الإداري.' });
    }

    // 2. Update password in Supabase Auth via Admin API
    const { error: updateAuthErr } = await supabaseAdmin!.auth.admin.updateUserById(targetUserId, {
      password: cleanNew,
    });

    if (updateAuthErr) {
      return res.status(400).json({ error: updateAuthErr.message || 'تعذر تحديث كلمة المرور في Supabase Auth' });
    }

    // 3. Mark must_change_password = false in profiles table
    const { error: profileUpdateErr } = await supabaseAdmin!
      .from('profiles')
      .update({
        must_change_password: false,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', targetUserId);

    if (profileUpdateErr) {
      console.warn('Profile update warning:', profileUpdateErr);
    }

    return res.json({
      success: true,
      message: 'تم تغيير كلمة المرور بنجاح',
      user: {
        id: targetProfile.user_id,
        name: targetProfile.full_name,
        role: targetProfile.role,
        email: targetEmail,
        is_active: targetProfile.is_active,
        must_change_password: false,
      },
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء تغيير كلمة المرور' });
  }
});

app.get('/api/auth/me', requireActiveStaff, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const profile = req.profile!;

  res.json({
    user: {
      id: profile.user_id,
      name: profile.full_name,
      role: profile.role,
      email: user.email,
      is_active: profile.is_active,
      must_change_password: profile.must_change_password,
    },
  });
});

// ==============================================================================
// 6. Admin Management of Senders (Fail-Closed, Supabase Only)
// ==============================================================================
app.get('/api/admin/senders', requireActiveStaff, requireAdminRole, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const { data: dbProfiles, error } = await supabaseAdmin!
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'تعذر استرجاع قائمة المرسلين من قاعدة البيانات' });
    }

    const { data: usersData, error: usersError } = await supabaseAdmin!.auth.admin.listUsers();
    if (usersError) {
      return res.status(500).json({ error: 'تعذر استرجاع بيانات المستخدمين من Supabase Auth' });
    }

    const emailMap = new Map<string, string>();
    usersData?.users?.forEach((u) => emailMap.set(u.id, u.email || ''));

    const enriched = (dbProfiles || []).map((p: Profile) => ({
      id: p.user_id,
      name: p.full_name,
      email: emailMap.get(p.user_id) || '',
      role: p.role,
      is_active: p.is_active,
      must_change_password: p.must_change_password,
      created_at: p.created_at,
    }));

    return res.json({ senders: enriched });
  } catch (e: unknown) {
    const err = e as { message?: string };
    return res.status(500).json({ error: err.message || 'حدث خطأ في الخادم' });
  }
});

app.post('/api/admin/senders', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const { name, email, temp_password, is_active } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'الرجاء إدخال اسم المرسل' });
  }

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'الرجاء إدخال بريد إلكتروني صحيح' });
  }

  if (!temp_password || typeof temp_password !== 'string' || temp_password.length < 6) {
    return res.status(400).json({ error: 'كلمة المرور المؤقتة يجب أن تتكون من 6 خانات على الأقل' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    // 1. Create user via Supabase Auth Admin API (Server-Side)
    const { data: authUser, error: authError } = await supabaseAdmin!.auth.admin.createUser({
      email: normalizedEmail,
      password: String(temp_password),
      email_confirm: true,
      user_metadata: {
        full_name: name.trim(),
      },
    });

    if (authError || !authUser?.user) {
      return res.status(400).json({ error: authError?.message || 'تعذر إنشاء الحساب في Supabase Auth' });
    }

    const newUserId = authUser.user.id;

    // 2. Insert profile with role = 'sender' strictly
    const { data: newProfile, error: profError } = await supabaseAdmin!
      .from('profiles')
      .upsert(
        {
          user_id: newUserId,
          full_name: name.trim(),
          role: 'sender',
          is_active: is_active ?? true,
          must_change_password: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select()
      .single();

    if (profError || !newProfile) {
      return res.status(500).json({ error: 'تعذر إنشاء الملف التعريفي في جدول profiles' });
    }

    // Temporary password returned once to Admin UI, NEVER stored
    return res.status(201).json({
      success: true,
      sender: {
        id: newProfile.user_id,
        name: newProfile.full_name,
        email: normalizedEmail,
        role: newProfile.role,
        is_active: newProfile.is_active,
        must_change_password: true,
        created_at: newProfile.created_at,
      },
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء إنشاء المرسل' });
  }
});

app.patch('/api/admin/senders/:id/status', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { is_active } = req.body;

  if (id === req.user?.id) {
    return res.status(400).json({ error: 'لا يمكنك تعطيل حسابك الإداري الحالي' });
  }

  const newStatus = typeof is_active === 'boolean' ? is_active : true;

  try {
    const { error } = await supabaseAdmin!
      .from('profiles')
      .update({
        is_active: newStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', id);

    if (error) {
      return res.status(500).json({ error: 'تعذر تعديل حالة الحساب في قاعدة البيانات' });
    }

    if (!newStatus) {
      // Force terminate active sessions on Supabase Auth
      await supabaseAdmin!.auth.admin.signOut(id).catch(() => {});
    }

    return res.json({
      success: true,
      sender: {
        id,
        is_active: newStatus,
      },
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء تعديل الحالة' });
  }
});

app.post('/api/admin/senders/:id/reset-password', requireActiveStaff, requireAdminRole, async (req: Request, res: Response) => {
  const { id } = req.params;
  const { temp_password } = req.body;

  if (!temp_password || String(temp_password).length < 6) {
    return res.status(400).json({ error: 'كلمة المرور المؤقتة يجب ألا تقل عن 6 خانات' });
  }

  try {
    // 1. Update password in Supabase Auth
    const { error: authError } = await supabaseAdmin!.auth.admin.updateUserById(id, {
      password: String(temp_password),
    });

    if (authError) {
      return res.status(400).json({ error: authError.message || 'تعذر إعادة تعيين كلمة المرور في Supabase Auth' });
    }

    // 2. Require password change on first login
    const { error: profileError } = await supabaseAdmin!
      .from('profiles')
      .update({
        must_change_password: true,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', id);

    if (profileError) {
      return res.status(500).json({ error: 'تعذر تحديث حالة كلمة المرور في جدول profiles' });
    }

    return res.json({
      success: true,
      message: 'تم إعادة تعيين كلمة المرور المؤقتة بنجاح، ويُلزم المرسل بتغييرها فور الدخول.',
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء إعادة تعيين كلمة المرور' });
  }
});

app.patch('/api/admin/senders/:id/name', requireActiveStaff, requireAdminRole, async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'الرجاء إدخال اسم المرسل' });
  }

  const trimmed = name.trim();

  try {
    const { error: profileError } = await supabaseAdmin!
      .from('profiles')
      .update({
        full_name: trimmed,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', id);

    if (profileError) {
      return res.status(500).json({ error: 'تعذر تعديل الاسم في قاعدة البيانات' });
    }

    await supabaseAdmin!.auth.admin.updateUserById(id, {
      user_metadata: { full_name: trimmed },
    }).catch(() => {});

    return res.json({
      success: true,
      sender: {
        id,
        name: trimmed,
      },
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء تعديل الاسم' });
  }
});

app.delete('/api/admin/senders/:id', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  if (id === req.user?.id) {
    return res.status(400).json({ error: 'لا يمكن حذف الحساب الإداري الحالي' });
  }

  try {
    const { error: authError } = await supabaseAdmin!.auth.admin.deleteUser(id);
    if (authError) {
      return res.status(500).json({ error: authError.message || 'تعذر حذف المستخدم من Supabase Auth' });
    }

    await supabaseAdmin!.from('profiles').delete().eq('user_id', id);

    return res.json({ success: true, message: 'تم حذف حساب المرسل بنجاح' });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء حذف المرسل' });
  }
});

// ==============================================================================
// 7. Announcement Endpoints (Strictly Database-backed, Fail-Closed)
// ==============================================================================
app.get('/api/announcements/active', async (_req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  try {
    const { data, error } = await supabaseClient!
      .from('announcements')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: 'تعذر جلب الإعلان النشط من قاعدة البيانات' });
    }

    return res.json({ announcement: data || null });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء جلب الإعلان النشط' });
  }
});

app.get('/api/announcements/history', requireActiveStaff, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const { data, error } = await supabaseClient!
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) {
      return res.status(500).json({ error: 'تعذر جلب سجل الإعلانات من قاعدة البيانات' });
    }

    return res.json({ announcements: data || [] });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء جلب سجل الإعلانات' });
  }
});

app.post(
  '/api/announcements',
  requireActiveStaff,
  requirePasswordChanged,
  async (req: AuthenticatedRequest, res: Response) => {
    const { message, type, gate_name } = req.body;
    const user = req.user!;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'الرجاء كتابة نص الإعلان أولاً' });
    }

    const validTypes = ['START', 'WAIT', 'PAUSED', 'GATE', 'INFO', 'ENDED'];
    if (!type || !validTypes.includes(type)) {
      return res.status(400).json({ error: 'نوع الإعلان غير صالح' });
    }

    const trimmedMessage = message.trim();
    if (trimmedMessage.length > 300) {
      return res.status(400).json({ error: 'رسالة الإعلان يجب ألا تتجاوز 300 حرف' });
    }

    try {
      // Execute atomic publish function or transaction
      const { data: rpcData, error: rpcError } = await supabaseAdmin!.rpc('publish_announcement', {
        p_message: trimmedMessage,
        p_type: type,
        p_gate_name: gate_name ? String(gate_name).trim() : null,
      });

      if (!rpcError && rpcData) {
        broadcastAnnouncement(rpcData);
        return res.status(201).json({ success: true, announcement: rpcData });
      }

      // Fallback SQL execution if RPC function is not yet created
      await supabaseAdmin!
        .from('announcements')
        .update({ is_active: false })
        .eq('is_active', true);

      const { data: newRow, error: insertError } = await supabaseAdmin!
        .from('announcements')
        .insert({
          message: trimmedMessage,
          type,
          is_active: true,
          created_by: user.id,
          gate_name: gate_name ? String(gate_name).trim() : null,
        })
        .select()
        .single();

      if (insertError || !newRow) {
        return res.status(500).json({ error: insertError?.message || 'تعذر نشر الإعلان في قاعدة البيانات' });
      }

      broadcastAnnouncement(newRow);
      return res.status(201).json({ success: true, announcement: newRow });
    } catch (err: unknown) {
      const e = err as { message?: string };
      return res.status(500).json({ error: e.message || 'حدث خطأ أثناء نشر الإعلان' });
    }
  }
);

app.post(
  '/api/announcements/end',
  requireActiveStaff,
  requirePasswordChanged,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const { error: rpcError } = await supabaseAdmin!.rpc('end_active_announcement');
      if (rpcError) {
        const { error: updateError } = await supabaseAdmin!
          .from('announcements')
          .update({ is_active: false })
          .eq('is_active', true);

        if (updateError) {
          return res.status(500).json({ error: 'تعذر إنهاء حالة الانصراف في قاعدة البيانات' });
        }
      }

      broadcastAnnouncement(null);
      return res.json({ success: true });
    } catch (err: unknown) {
      const e = err as { message?: string };
      return res.status(500).json({ error: e.message || 'حدث خطأ أثناء إنهاء الإعلان' });
    }
  }
);

app.get('/api/announcements/stream', async (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  let activeAnnouncement: Announcement | null = null;
  if (supabaseClient) {
    try {
      const { data } = await supabaseClient
        .from('announcements')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      activeAnnouncement = data || null;
    } catch {
      // ignore
    }
  }

  res.write(`event: announcement_update\ndata: ${JSON.stringify({ announcement: activeAnnouncement })}\n\n`);

  sseClients.add(res);

  _req.on('close', () => {
    sseClients.delete(res);
  });
});

// ==============================================================================
// 8. School Settings Endpoints (Persisted in public.settings table in Supabase)
// ==============================================================================
const DEFAULT_SCHOOL_SETTINGS = {
  name: 'مدرسة الأندلس الأهلية',
  subTitle: 'نظام متابعة انصراف الطلاب المباشر',
  gates: [
    'البوابة الرئيسية',
    'البوابة رقم 2 (الساحة الشرقية)',
    'بوابة الروضة والصفوف المبكرة',
    'بوابة مسار الحافلات',
  ],
};

app.get('/api/school-info', async (_req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  try {
    const { data, error } = await supabaseClient!
      .from('settings')
      .select('value')
      .eq('key', 'school_info')
      .maybeSingle();

    if (!error && data?.value) {
      return res.json(data.value);
    }

    // If row doesn't exist yet, insert default settings via service role
    if (supabaseAdmin) {
      try {
        await supabaseAdmin
          .from('settings')
          .upsert({
            key: 'school_info',
            value: DEFAULT_SCHOOL_SETTINGS,
            updated_at: new Date().toISOString(),
          });
      } catch {
        // ignore
      }
    }

    return res.json(DEFAULT_SCHOOL_SETTINGS);
  } catch {
    return res.json(DEFAULT_SCHOOL_SETTINGS);
  }
});

app.put('/api/school-info', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const { name, subTitle, gates } = req.body;
  const user = req.user!;

  try {
    const { data: currentData } = await supabaseClient!
      .from('settings')
      .select('value')
      .eq('key', 'school_info')
      .maybeSingle();

    const currentSettings = currentData?.value || DEFAULT_SCHOOL_SETTINGS;

    const updatedSettings = {
      name: name && typeof name === 'string' ? name.trim() : currentSettings.name,
      subTitle: subTitle && typeof subTitle === 'string' ? subTitle.trim() : currentSettings.subTitle,
      gates: Array.isArray(gates) ? gates.map((g) => String(g).trim()).filter(Boolean) : currentSettings.gates,
    };

    const { error: upsertError } = await supabaseAdmin!
      .from('settings')
      .upsert({
        key: 'school_info',
        value: updatedSettings,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      });

    if (upsertError) {
      return res.status(500).json({ error: 'تعذر حفظ إعدادات المدرسة في جدول settings' });
    }

    return res.json({ success: true, schoolInfo: updatedSettings });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء حفظ إعدادات المدرسة' });
  }
});

// ==============================================================================
// 9. Server Initialization
// ==============================================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Live School Dismissal server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal: Server startup error:', err);
  process.exit(1);
});
