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
  school_id?: string | null;
  is_super_admin?: boolean;
  created_at: string;
  updated_at: string;
}

export interface SchoolRecord {
  id: string;
  slug: string;
  name: string;
  sub_title: string;
  logo_url?: string | null;
  gates: string[];
  is_active: boolean;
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
  school_id?: string | null;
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
// 4. Real-time Server-Sent Events (SSE) Stream (Per-School Isolated)
// ==============================================================================
interface SseClient {
  res: Response;
  schoolId: string | null;
}
const sseClients = new Set<SseClient>();

function broadcastAnnouncement(announcement: Announcement | null, targetSchoolId?: string | null) {
  const effectiveSchoolId = announcement?.school_id ?? targetSchoolId ?? null;
  const payload = JSON.stringify({ announcement });
  const message = `event: announcement_update\ndata: ${payload}\n\n`;

  for (const client of sseClients) {
    if (effectiveSchoolId && client.schoolId && client.schoolId !== effectiveSchoolId) {
      continue;
    }
    try {
      client.res.write(message);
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
        async (payload) => {
          if (!supabaseAdmin) return;
          const changedRow = (payload.new || payload.old) as Partial<Announcement> | undefined;
          const schoolId = changedRow?.school_id ?? null;

          let query = supabaseAdmin
            .from('announcements')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(1);

          if (schoolId) {
            query = query.eq('school_id', schoolId);
          }

          const { data } = await query.maybeSingle();
          broadcastAnnouncement((data as Announcement) || null, schoolId);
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
      client.res.write(': ping\n\n');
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
        school_id: profile.school_id ?? null,
        is_super_admin: Boolean(profile.is_super_admin),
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
      school_id: profile.school_id ?? null,
      is_super_admin: Boolean(profile.is_super_admin),
    },
  });
});

// ==============================================================================
// 6. Admin Management of Senders (Fail-Closed, Multi-School Isolated)
// ==============================================================================
app.get('/api/admin/senders', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const requestedSchoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';

    let query = supabaseAdmin!
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (profile.is_super_admin) {
      if (requestedSchoolId) {
        query = query.eq('school_id', requestedSchoolId);
      }
    } else if (profile.school_id) {
      query = query.eq('school_id', profile.school_id);
    }

    const { data: dbProfiles, error } = await query;

    if (error) {
      return res.status(500).json({ error: 'تعذر استرجاع قائمة المرسلين من قاعدة البيانات' });
    }

    const { data: usersData, error: usersError } = await supabaseAdmin!.auth.admin.listUsers();
    if (usersError) {
      return res.status(500).json({ error: 'تعذر استرجاع بيانات المستخدمين من Supabase Auth' });
    }

    const emailMap = new Map<string, string>();
    usersData?.users?.forEach((u) => emailMap.set(u.id, u.email || ''));

    // Fetch school names map if schools table exists
    const schoolNameMap = new Map<string, string>();
    try {
      const { data: schoolsList } = await supabaseAdmin!.from('schools').select('id, name');
      schoolsList?.forEach((s: { id: string; name: string }) => schoolNameMap.set(s.id, s.name));
    } catch {
      // ignore if schools table not migrated yet
    }

    const enriched = (dbProfiles || []).map((p: Profile) => ({
      id: p.user_id,
      name: p.full_name,
      email: emailMap.get(p.user_id) || '',
      role: p.role,
      is_active: p.is_active,
      must_change_password: p.must_change_password,
      school_id: p.school_id ?? null,
      school_name: p.school_id ? schoolNameMap.get(p.school_id) || null : null,
      is_super_admin: Boolean(p.is_super_admin),
      created_at: p.created_at,
    }));

    return res.json({ senders: enriched });
  } catch (e: unknown) {
    const err = e as { message?: string };
    return res.status(500).json({ error: err.message || 'حدث خطأ في الخادم' });
  }
});

app.post('/api/admin/senders', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const { name, email, temp_password, is_active, role, school_id } = req.body;
  const adminProfile = req.profile!;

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
  const targetRole: UserRole = adminProfile.is_super_admin && role === 'admin' ? 'admin' : 'sender';
  const targetSchoolId = adminProfile.is_super_admin
    ? school_id || adminProfile.school_id || null
    : adminProfile.school_id || null;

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

    // 2. Insert profile with assigned school_id & role
    const profilePayload: Record<string, unknown> = {
      user_id: newUserId,
      full_name: name.trim(),
      email: normalizedEmail,
      role: targetRole,
      is_active: is_active ?? true,
      must_change_password: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (targetSchoolId) {
      profilePayload.school_id = targetSchoolId;
    }

    const { data: newProfile, error: profError } = await supabaseAdmin!
      .from('profiles')
      .upsert(profilePayload, { onConflict: 'user_id' })
      .select()
      .single();

    if (profError || !newProfile) {
      return res.status(500).json({ error: 'تعذر إنشاء الملف التعريفي في جدول profiles' });
    }

    return res.status(201).json({
      success: true,
      sender: {
        id: newProfile.user_id,
        name: newProfile.full_name,
        email: normalizedEmail,
        role: newProfile.role,
        is_active: newProfile.is_active,
        must_change_password: true,
        school_id: newProfile.school_id ?? null,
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

app.patch('/api/admin/senders/:id/school', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.profile?.is_super_admin) {
    return res.status(403).json({ error: 'فقط المشرف العام يمكنه نقل الحسابات بين المدارس' });
  }

  const { id } = req.params;
  const { school_id } = req.body;

  if (!school_id || typeof school_id !== 'string') {
    return res.status(400).json({ error: 'الرجاء اختيار المدرسة المستهدفة' });
  }

  try {
    const { data: schoolRow, error: schoolErr } = await supabaseAdmin!
      .from('schools')
      .select('id, name')
      .eq('id', school_id)
      .maybeSingle();

    if (schoolErr || !schoolRow) {
      return res.status(404).json({ error: 'المدرسة المختارة غير موجودة' });
    }

    const { error: profileError } = await supabaseAdmin!
      .from('profiles')
      .update({
        school_id,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', id);

    if (profileError) {
      return res.status(500).json({ error: 'تعذر نقل الحساب إلى المدرسة الجديدة' });
    }

    return res.json({
      success: true,
      sender: {
        id,
        school_id,
        school_name: schoolRow.name,
      },
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء تحويل المدرسة' });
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
// 7. Announcement Endpoints (Strictly Database-backed, Per-School Isolated)
// ==============================================================================
async function resolveDefaultSchoolId(): Promise<string | null> {
  if (!supabaseAdmin) return null;
  try {
    const { data } = await supabaseAdmin
      .from('schools')
      .select('id')
      .eq('slug', 'main')
      .maybeSingle();
    return data?.id ?? null;
  } catch {
    return null;
  }
}

app.get('/api/announcements/active', async (req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  try {
    const requestedSchoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
    const effectiveSchoolId = requestedSchoolId || (await resolveDefaultSchoolId());

    let query = supabaseClient!
      .from('announcements')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1);

    if (effectiveSchoolId) {
      query = query.eq('school_id', effectiveSchoolId);
    }

    const { data, error } = await query.maybeSingle();

    if (error) {
      return res.status(500).json({ error: 'تعذر جلب الإعلان النشط من قاعدة البيانات' });
    }

    return res.json({ announcement: data || null });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء جلب الإعلان النشط' });
  }
});

app.get('/api/announcements/history', requireActiveStaff, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const requestedSchoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
    const effectiveSchoolId =
      profile.is_super_admin && requestedSchoolId
        ? requestedSchoolId
        : profile.school_id || (await resolveDefaultSchoolId());

    let query = supabaseAdmin!
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);

    if (effectiveSchoolId) {
      query = query.eq('school_id', effectiveSchoolId);
    }

    const { data, error } = await query;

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
    const { message, type, gate_name, school_id } = req.body;
    const user = req.user!;
    const profile = req.profile!;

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

    const targetSchoolId =
      profile.is_super_admin && school_id
        ? String(school_id)
        : profile.school_id || (await resolveDefaultSchoolId());

    try {
      // Execute atomic publish function or transaction
      const { data: rpcData, error: rpcError } = await supabaseAdmin!.rpc('publish_announcement', {
        p_message: trimmedMessage,
        p_type: type,
        p_gate_name: gate_name ? String(gate_name).trim() : null,
        p_school_id: targetSchoolId || null,
      });

      if (!rpcError && rpcData) {
        broadcastAnnouncement(rpcData as Announcement, targetSchoolId);
        return res.status(201).json({ success: true, announcement: rpcData });
      }

      // Fallback SQL execution
      let deactivateQuery = supabaseAdmin!
        .from('announcements')
        .update({ is_active: false })
        .eq('is_active', true);

      if (targetSchoolId) {
        deactivateQuery = deactivateQuery.eq('school_id', targetSchoolId);
      }
      await deactivateQuery;

      const insertPayload: Record<string, unknown> = {
        message: trimmedMessage,
        type,
        is_active: true,
        created_by: user.id,
        gate_name: gate_name ? String(gate_name).trim() : null,
      };
      if (targetSchoolId) {
        insertPayload.school_id = targetSchoolId;
      }

      const { data: newRow, error: insertError } = await supabaseAdmin!
        .from('announcements')
        .insert(insertPayload)
        .select()
        .single();

      if (insertError || !newRow) {
        return res.status(500).json({ error: insertError?.message || 'تعذر نشر الإعلان في قاعدة البيانات' });
      }

      broadcastAnnouncement(newRow as Announcement, targetSchoolId);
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
  async (req: AuthenticatedRequest, res: Response) => {
    const profile = req.profile!;
    const requestedSchoolId = typeof req.body?.school_id === 'string' ? req.body.school_id : '';
    const targetSchoolId =
      profile.is_super_admin && requestedSchoolId
        ? requestedSchoolId
        : profile.school_id || (await resolveDefaultSchoolId());

    try {
      const { error: rpcError } = await supabaseAdmin!.rpc('end_active_announcement', {
        p_school_id: targetSchoolId || null,
      });

      if (rpcError) {
        let updateQuery = supabaseAdmin!
          .from('announcements')
          .update({ is_active: false })
          .eq('is_active', true);

        if (targetSchoolId) {
          updateQuery = updateQuery.eq('school_id', targetSchoolId);
        }

        const { error: updateError } = await updateQuery;

        if (updateError) {
          return res.status(500).json({ error: 'تعذر إنهاء حالة الانصراف في قاعدة البيانات' });
        }
      }

      broadcastAnnouncement(null, targetSchoolId);
      return res.json({ success: true });
    } catch (err: unknown) {
      const e = err as { message?: string };
      return res.status(500).json({ error: e.message || 'حدث خطأ أثناء إنهاء الإعلان' });
    }
  }
);

app.get('/api/announcements/stream', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  const requestedSchoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
  const effectiveSchoolId = requestedSchoolId || (await resolveDefaultSchoolId());

  let activeAnnouncement: Announcement | null = null;
  if (supabaseClient) {
    try {
      let query = supabaseClient
        .from('announcements')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1);

      if (effectiveSchoolId) {
        query = query.eq('school_id', effectiveSchoolId);
      }

      const { data } = await query.maybeSingle();
      activeAnnouncement = (data as Announcement) || null;
    } catch {
      // ignore
    }
  }

  res.write(`event: announcement_update\ndata: ${JSON.stringify({ announcement: activeAnnouncement })}\n\n`);

  const client: SseClient = { res, schoolId: effectiveSchoolId };
  sseClients.add(client);

  req.on('close', () => {
    sseClients.delete(client);
  });
});

// ==============================================================================
// 8. Multi-School Endpoints & Legacy School Settings Endpoints
// ==============================================================================
const DEFAULT_SCHOOL_SETTINGS = {
  name: 'موقع Nidaa',
  subTitle: 'نظام متابعة انصراف الطلاب المباشر',
  logoUrl: null as string | null,
  gates: [
    'البوابة الرئيسية',
    'البوابة رقم 2 (الساحة الشرقية)',
    'بوابة الروضة والصفوف المبكرة',
    'بوابة مسار الحافلات',
  ],
};

// Public: Fetch active school by slug (for /s/:slug)
app.get('/api/schools/by-slug/:slug', async (req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!slug) {
    return res.status(400).json({ error: 'معرف المدرسة غير صالح' });
  }

  try {
    const { data, error } = await supabaseClient!
      .from('schools')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (error || !data) {
      return res.status(404).json({ error: 'لم يتم العثور على المدرسة المطلوبة' });
    }

    if (!data.is_active) {
      return res.status(403).json({ error: 'صفحة هذه المدرسة معطلة حالياً' });
    }

    return res.json({ school: data });
  } catch {
    return res.status(500).json({ error: 'تعذر جلب بيانات المدرسة' });
  }
});

// Admin: List schools (Super Admin sees all; School Admin sees own school)
app.get('/api/schools', requireActiveStaff, async (req: AuthenticatedRequest, res: Response) => {
  const profile = req.profile!;
  try {
    let query = supabaseAdmin!.from('schools').select('*').order('created_at', { ascending: true });
    if (!profile.is_super_admin && profile.school_id) {
      query = query.eq('id', profile.school_id);
    }

    const { data, error } = await query;
    if (error) {
      return res.status(500).json({ error: 'تعذر جلب قائمة المدارس' });
    }
    return res.json({ schools: data || [] });
  } catch {
    return res.status(500).json({ error: 'حدث خطأ أثناء جلب المدارس' });
  }
});

// Super Admin: Create a new school
app.post('/api/schools', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const profile = req.profile!;
  if (!profile.is_super_admin) {
    return res.status(403).json({ error: 'صلاحيات مدير النظام العام مطلوبة لإضافة مدارس جديدة' });
  }

  const { name, slug, sub_title, logo_url, gates, is_active } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'الرجاء إدخال اسم المدرسة' });
  }

  const cleanSlug = String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleanSlug || cleanSlug.length < 2) {
    return res.status(400).json({ error: 'الرابط المختصر للمدرسة يجب أن يحتوي على حروف إنجليزية أو أرقام (حرفين على الأقل)' });
  }

  try {
    const { data: created, error } = await supabaseAdmin!
      .from('schools')
      .insert({
        name: name.trim(),
        slug: cleanSlug,
        sub_title: sub_title && typeof sub_title === 'string' && sub_title.trim()
          ? sub_title.trim()
          : DEFAULT_SCHOOL_SETTINGS.subTitle,
        logo_url: logo_url || null,
        gates: Array.isArray(gates) && gates.length > 0 ? gates : DEFAULT_SCHOOL_SETTINGS.gates,
        is_active: typeof is_active === 'boolean' ? is_active : true,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'هذا الرابط المختصر (Slug) مستخدم بالفعل لمدرسة أخرى' });
      }
      return res.status(500).json({ error: error.message || 'تعذر إنشاء المدرسة' });
    }

    return res.status(201).json({ success: true, school: created });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء إنشاء المدرسة' });
  }
});

// Update school settings & logo (Super Admin or School Admin for their own school)
app.put('/api/schools/:id', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const profile = req.profile!;
  const schoolId = req.params.id;

  if (!profile.is_super_admin && profile.school_id !== schoolId) {
    return res.status(403).json({ error: 'غير مصرح لك بتعديل إعدادات مدرسة أخرى' });
  }

  const { name, slug, sub_title, logo_url, gates, is_active } = req.body;

  try {
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof sub_title === 'string' && sub_title.trim()) updates.sub_title = sub_title.trim();
    if (logo_url !== undefined) updates.logo_url = logo_url || null;
    if (Array.isArray(gates)) updates.gates = gates.map((g) => String(g).trim()).filter(Boolean);
    if (profile.is_super_admin && typeof is_active === 'boolean') updates.is_active = is_active;
    if (profile.is_super_admin && typeof slug === 'string' && slug.trim()) {
      const cleanSlug = slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (cleanSlug.length >= 2) updates.slug = cleanSlug;
    }

    const { data: updated, error } = await supabaseAdmin!
      .from('schools')
      .update(updates)
      .eq('id', schoolId)
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'هذا الرابط المختصر مستخدم بالفعل لمدرسة أخرى' });
      }
      return res.status(500).json({ error: error.message || 'تعذر تحديث بيانات المدرسة' });
    }

    return res.json({ success: true, school: updated });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء تحديث المدرسة' });
  }
});

// Super Admin: Delete a school (cannot delete 'main')
app.delete('/api/schools/:id', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const profile = req.profile!;
  if (!profile.is_super_admin) {
    return res.status(403).json({ error: 'صلاحيات مدير النظام العام مطلوبة لحذف مدرسة' });
  }

  const schoolId = req.params.id;
  try {
    const { data: existing } = await supabaseAdmin!
      .from('schools')
      .select('slug')
      .eq('id', schoolId)
      .maybeSingle();

    if (existing?.slug === 'main') {
      return res.status(400).json({ error: 'لا يمكن حذف المدرسة الرئيسية الافتراضية' });
    }

    const { error } = await supabaseAdmin!.from('schools').delete().eq('id', schoolId);
    if (error) {
      return res.status(500).json({ error: error.message || 'تعذر حذف المدرسة' });
    }
    return res.json({ success: true });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء حذف المدرسة' });
  }
});

app.get('/api/school-info', async (req: Request, res: Response) => {
  if (!assertSupabaseConfigured(res)) return;

  const slugParam = typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';
  const schoolIdParam = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';

  try {
    // Try schools table first
    let schoolQuery = supabaseClient!.from('schools').select('*');
    if (schoolIdParam) {
      schoolQuery = schoolQuery.eq('id', schoolIdParam);
    } else if (slugParam) {
      schoolQuery = schoolQuery.eq('slug', slugParam);
    } else {
      schoolQuery = schoolQuery.eq('slug', 'main');
    }

    const { data: schoolRow, error: schoolErr } = await schoolQuery.maybeSingle();
    if (!schoolErr && schoolRow) {
      return res.json({
        id: schoolRow.id,
        slug: schoolRow.slug,
        name: schoolRow.name,
        subTitle: schoolRow.sub_title,
        logoUrl: schoolRow.logo_url || null,
        gates: Array.isArray(schoolRow.gates) && schoolRow.gates.length > 0 ? schoolRow.gates : DEFAULT_SCHOOL_SETTINGS.gates,
      });
    }

    // Legacy fallback to settings table
    const { data, error } = await supabaseClient!
      .from('settings')
      .select('value')
      .eq('key', 'school_info')
      .maybeSingle();

    if (!error && data?.value) {
      return res.json(data.value);
    }

    return res.json(DEFAULT_SCHOOL_SETTINGS);
  } catch {
    return res.json(DEFAULT_SCHOOL_SETTINGS);
  }
});

app.put('/api/school-info', requireActiveStaff, requireAdminRole, async (req: AuthenticatedRequest, res: Response) => {
  const { name, subTitle, logoUrl, gates, schoolId } = req.body;
  const user = req.user!;
  const profile = req.profile!;

  const targetSchoolId =
    profile.is_super_admin && schoolId
      ? String(schoolId)
      : profile.school_id || (await resolveDefaultSchoolId());

  try {
    if (targetSchoolId) {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (name && typeof name === 'string') updates.name = name.trim();
      if (subTitle && typeof subTitle === 'string') updates.sub_title = subTitle.trim();
      if (logoUrl !== undefined) updates.logo_url = logoUrl || null;
      if (Array.isArray(gates)) updates.gates = gates.map((g) => String(g).trim()).filter(Boolean);

      const { data: updatedSchool, error: schoolUpdateErr } = await supabaseAdmin!
        .from('schools')
        .update(updates)
        .eq('id', targetSchoolId)
        .select()
        .maybeSingle();

      if (!schoolUpdateErr && updatedSchool) {
        return res.json({
          success: true,
          schoolInfo: {
            id: updatedSchool.id,
            slug: updatedSchool.slug,
            name: updatedSchool.name,
            subTitle: updatedSchool.sub_title,
            logoUrl: updatedSchool.logo_url || null,
            gates: updatedSchool.gates,
          },
        });
      }
    }

    const { data: currentData } = await supabaseClient!
      .from('settings')
      .select('value')
      .eq('key', 'school_info')
      .maybeSingle();

    const currentSettings = currentData?.value || DEFAULT_SCHOOL_SETTINGS;

    const updatedSettings = {
      name: name && typeof name === 'string' ? name.trim() : currentSettings.name,
      subTitle: subTitle && typeof subTitle === 'string' ? subTitle.trim() : currentSettings.subTitle,
      logoUrl: logoUrl !== undefined ? logoUrl : currentSettings.logoUrl || null,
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

// Quick Announcements customization per school (stored in settings table)
app.get('/api/quick-announcements', requireActiveStaff, async (req: AuthenticatedRequest, res: Response) => {
  const profile = req.profile!;
  const requestedSchoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
  const targetSchoolId = profile.is_super_admin && requestedSchoolId ? requestedSchoolId : profile.school_id;
  const key = targetSchoolId ? `quick_announcements:${targetSchoolId}` : 'quick_announcements';

  try {
    const { data, error } = await supabaseClient!
      .from('settings')
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (!error && Array.isArray(data?.value)) {
      return res.json({ items: data.value });
    }
    return res.json({ items: null });
  } catch {
    return res.json({ items: null });
  }
});

app.put('/api/quick-announcements', requireActiveStaff, async (req: AuthenticatedRequest, res: Response) => {
  const profile = req.profile!;
  const { items, schoolId } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'يجب وجود إعلان جاهز واحد على الأقل' });
  }

  const targetSchoolId =
    profile.is_super_admin && typeof schoolId === 'string' && schoolId.trim()
      ? schoolId.trim()
      : profile.school_id;
  const key = targetSchoolId ? `quick_announcements:${targetSchoolId}` : 'quick_announcements';

  try {
    const { error } = await supabaseAdmin!
      .from('settings')
      .upsert({
        key,
        value: items,
        updated_at: new Date().toISOString(),
        updated_by: req.user!.id,
      });

    if (error) {
      return res.status(500).json({ error: 'تعذر حفظ الإعلانات الجاهزة' });
    }

    return res.json({ success: true, items });
  } catch (err: unknown) {
    const e = err as { message?: string };
    return res.status(500).json({ error: e.message || 'حدث خطأ أثناء حفظ الإعلانات الجاهزة' });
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
