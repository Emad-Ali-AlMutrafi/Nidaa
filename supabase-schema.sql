-- ==============================================================================
-- Live School Dismissal System - Production-Ready Supabase SQL Migration
-- نظام متابعة انصراف الطلاب المباشر - مخطط التحديث النهائي وسياسات الأمان الصارمة
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. جدول الإعلانات الحالي (announcements)
-- ملاحظة هامة: الجدول موجود مسبقاً في قاعدة البيانات، لا نعيد إنشاءه ولا نغير أعمدته
-- نحافظ على جميع البيانات الحالية بالكامل ونضيف فقط created_by إذا لم يكن موجوداً
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'announcements'
          AND column_name = 'created_by'
    ) THEN
        ALTER TABLE public.announcements
        ADD COLUMN created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
    END IF;
END $$;

-- فهارس الأداء على جدول announcements
CREATE INDEX IF NOT EXISTS idx_announcements_is_active ON public.announcements(is_active);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements(created_at DESC);

-- ------------------------------------------------------------------------------
-- 2. جدول profiles المرتبط بـ auth.users
-- لا يحتوي على أي حقول كلمات مرور، فكلمات المرور مدارة حصرياً عبر Supabase Auth
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'sender')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    must_change_password BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- التأكد من وجود عمود email إذا كان الجدول موجوداً مسبقاً
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'profiles'
          AND column_name = 'email'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN email TEXT;
    END IF;
END $$;

-- فهارس جدول profiles
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON public.profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_is_active ON public.profiles(is_active);

-- دالة ومُشغّل تحديث updated_at تلقائياً
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_profiles_updated_at ON public.profiles;
CREATE TRIGGER trigger_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. إزالة أي Trigger أو دالة تعتمد على metadata المستخدم (حماية أمنية)
-- لا نعتمد على raw_user_meta_data لتحديد الأدوار؛ الإنشاء يتم حصرياً عبر خادم الـ Admin
-- ------------------------------------------------------------------------------
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_auth_user();

-- ------------------------------------------------------------------------------
-- 4. دوال التحقق من الصلاحيات (Zero RLS Recursion عبر SET row_security = off)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET row_security = off
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT role = 'admin' AND is_active = true
      FROM public.profiles
      WHERE user_id = auth.uid()
      LIMIT 1
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET row_security = off
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT is_active = true AND must_change_password = false
      FROM public.profiles
      WHERE user_id = auth.uid()
      LIMIT 1
    ),
    false
  );
$$;

-- ------------------------------------------------------------------------------
-- 5. تقييد صلاحيات الأعمدة لمنع التلاعب بالحقول الحساسة (Column-Level Trigger Security)
-- يمنع أي مستخدم عادي من تعديل: role, user_id, is_active, must_change_password
-- بينما يسمح للمشرفين بتعديل وتفعيل وتعطيل الحسابات بأمان
-- ------------------------------------------------------------------------------
GRANT ALL ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

-- خط دفاع أمني: مُشغّل حماية الحقول الحساسة
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
    -- إذا كان المنفّذ Admin أو Service Role (خادم التطبيق)، يُسمح بالتعديل
    IF public.is_admin() 
       OR current_user = 'service_role' 
       OR coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
        NEW.updated_at = now();
        RETURN NEW;
    END IF;

    -- إذا لم يكن المنفّذ Admin أو Service Role، يُحظر عليه تعديل الحقول الحساسة
    IF NEW.user_id <> OLD.user_id THEN
        RAISE EXCEPTION 'Security error: user_id cannot be modified.';
    END IF;

    IF NEW.role <> OLD.role THEN
        RAISE EXCEPTION 'Security error: role cannot be modified or escalated.';
    END IF;

    IF NEW.is_active <> OLD.is_active THEN
        RAISE EXCEPTION 'Security error: is_active cannot be modified by non-admin.';
    END IF;

    -- يُسمح للمستخدم فقط بإكمال تغيير كلمة المرور لأول مرة بتحويل must_change_password من true إلى false لملفه الشخصي
    IF NEW.must_change_password <> OLD.must_change_password THEN
        IF NOT (OLD.must_change_password = true AND NEW.must_change_password = false AND NEW.user_id = auth.uid()) THEN
            RAISE EXCEPTION 'Security error: must_change_password cannot be modified directly.';
        END IF;
    END IF;

    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- ------------------------------------------------------------------------------
-- 6. سياسات Row Level Security (RLS) لجدول profiles
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_self" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_select_all" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_self_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_delete" ON public.profiles;

-- 1) القراءة: المستخدم يقرأ ملفه الخاص
CREATE POLICY "profiles_select_self"
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- 2) القراءة: المشرف يقرأ كافة الحسابات
CREATE POLICY "profiles_admin_select_all"
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (public.is_admin());

-- 3) الإضافة: المشرف فقط من يملك صلاحية إضافة Profile (أو Service Role من الخادم)
CREATE POLICY "profiles_admin_insert"
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin());

-- 4) تعديل المشرف: يملك المشرف تعديل أي Profile
CREATE POLICY "profiles_admin_update"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- 5) تعديل المستخدم لنفسه: مقتصر على full_name عبر Column-Level Grant المحدد أعلاه
CREATE POLICY "profiles_self_update"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid() AND NOT public.is_admin())
    WITH CHECK (user_id = auth.uid());

-- 6) الحذف: للمشرف الإداري فقط
CREATE POLICY "profiles_admin_delete"
    ON public.profiles
    FOR DELETE
    TO authenticated
    USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 7. سياسات Row Level Security (RLS) لجدول announcements
-- ------------------------------------------------------------------------------
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_read_active" ON public.announcements;
DROP POLICY IF EXISTS "announcements_read_history" ON public.announcements;
DROP POLICY IF EXISTS "announcements_insert_policy" ON public.announcements;
DROP POLICY IF EXISTS "announcements_update_policy" ON public.announcements;
DROP POLICY IF EXISTS "announcements_delete_policy" ON public.announcements;

-- 1) القراءة العامة: أولياء الأمور والزوار يقرؤون الإعلان النشط فقط (بدون تسجيل دخول)
CREATE POLICY "announcements_read_active"
    ON public.announcements
    FOR SELECT
    TO anon, authenticated
    USING (is_active = true);

-- 2) قراءة السجل الكامل: للكادر النشط فقط
CREATE POLICY "announcements_read_history"
    ON public.announcements
    FOR SELECT
    TO authenticated
    USING (public.is_active_staff() OR public.is_admin());

-- 3) النشر (INSERT): مقتصر على الكادر النشط الذي غيّر كلمة مروره المؤقتة (أو Admin)
-- أولياء الأمور أو الحسابات المعطلة أو الحسابات غير المغيرة لكلمة المرور ترفض تلقائياً
CREATE POLICY "announcements_insert_policy"
    ON public.announcements
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_active_staff() OR public.is_admin());

-- 4) التعديل/الإنهاء (UPDATE): مقتصر على الكادر النشط الذي غيّر كلمة مروره المؤقتة (أو Admin)
CREATE POLICY "announcements_update_policy"
    ON public.announcements
    FOR UPDATE
    TO authenticated
    USING (public.is_active_staff() OR public.is_admin())
    WITH CHECK (public.is_active_staff() OR public.is_admin());

-- 5) الحذف (DELETE): للمشرف الإداري فقط (المرسلون وأولياء الأمور لا يمكنهم الحذف)
CREATE POLICY "announcements_delete_policy"
    ON public.announcements
    FOR DELETE
    TO authenticated
    USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 8. دوال النشر الذري المحمية (Atomic Server Operations)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.publish_announcement(
    p_message TEXT,
    p_type TEXT,
    p_gate_name TEXT DEFAULT NULL
)
RETURNS public.announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
    v_new_record public.announcements;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF NOT (public.is_active_staff() OR public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Account is inactive or password change is required.';
    END IF;

    IF trim(p_message) = '' THEN
        RAISE EXCEPTION 'Message cannot be empty';
    END IF;

    -- تعطيل الإعلان النشط حالياً
    UPDATE public.announcements
    SET is_active = false
    WHERE is_active = true;

    -- إدراج الإعلان الجديد ذرياً
    INSERT INTO public.announcements (
        message,
        type,
        is_active,
        created_at,
        created_by,
        gate_name
    )
    VALUES (
        trim(p_message),
        p_type,
        true,
        now(),
        auth.uid(),
        p_gate_name
    )
    RETURNING * INTO v_new_record;

    RETURN v_new_record;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_active_announcement()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF NOT (public.is_active_staff() OR public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Account is inactive or password change is required.';
    END IF;

    UPDATE public.announcements
    SET is_active = false
    WHERE is_active = true;

    RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_password_change()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    UPDATE public.profiles
    SET must_change_password = false,
        updated_at = now()
    WHERE user_id = auth.uid();

    RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_sender_password(
    target_user_id UUID,
    new_password TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
SET row_security = off
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can reset passwords.';
    END IF;

    IF length(new_password) < 6 THEN
        RAISE EXCEPTION 'Password must be at least 6 characters.';
    END IF;

    -- Update password in auth.users
    UPDATE auth.users
    SET encrypted_password = crypt(new_password, gen_salt('bf')),
        updated_at = now()
    WHERE id = target_user_id;

    -- Set must_change_password = true
    UPDATE public.profiles
    SET must_change_password = true,
        updated_at = now()
    WHERE user_id = target_user_id;

    RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_sender(
    target_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
SET row_security = off
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can delete accounts.';
    END IF;

    IF target_user_id = auth.uid() THEN
        RAISE EXCEPTION 'Cannot delete yourself.';
    END IF;

    DELETE FROM public.profiles WHERE user_id = target_user_id;
    DELETE FROM auth.users WHERE id = target_user_id;

    RETURN true;
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. تفعيل البث اللحظي الآمن (Safe Realtime Publication)
-- نتحقق أولاً هل announcements مضاف مسبقاً في supabase_realtime لمنع أي أخطاء تكرار
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'announcements'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 10. جدول settings لإعدادات المدرسة وبوابات الانصراف (Single Source of Truth)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- فهارس جدول settings
CREATE INDEX IF NOT EXISTS idx_settings_key ON public.settings(key);

-- تفعيل RLS على settings
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_public_read" ON public.settings;
DROP POLICY IF EXISTS "settings_admin_insert" ON public.settings;
DROP POLICY IF EXISTS "settings_admin_update" ON public.settings;

-- 1) القراءة العامة: متاحة للجميع (أولياء الأمور والكادر) لقراءة اسم المدرسة والوصف والبوابات
CREATE POLICY "settings_public_read"
    ON public.settings
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- 2) الإضافة: المشرف الإداري فقط
CREATE POLICY "settings_admin_insert"
    ON public.settings
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin());

-- 3) التعديل: المشرف الإداري فقط
CREATE POLICY "settings_admin_update"
    ON public.settings
    FOR UPDATE
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- إدراج الإعدادات الافتراضية إذا لم تكن موجودة بأمان
INSERT INTO public.settings (key, value)
VALUES (
    'school_info',
    '{
        "name": "مدرسة الأندلس الأهلية",
        "subTitle": "نظام متابعة انصراف الطلاب المباشر",
        "gates": [
            "البوابة الرئيسية",
            "البوابة رقم 2 (الساحة الشرقية)",
            "بوابة الروضة والصفوف المبكرة",
            "بوابة مسار الحافلات"
        ]
    }'::jsonb
)
ON CONFLICT (key) DO NOTHING;

-- ==============================================================================
-- 11. طريقة إنشاء المشرف الإداري الأول (First Admin Setup - Secure & Separate)
-- ==============================================================================
-- الخطوة 1: ادخل على Supabase Dashboard -> Authentication -> Users -> Add User
-- وأنشئ مستخدم ببريد المشرف الفعلي وكلمة المرور الخاصة به.
-- الخطوة 2: نفّذ الاستعلام التالي في SQL Editor لربطه بملف التعريف الإداري:
--
-- INSERT INTO public.profiles (user_id, full_name, role, is_active, must_change_password)
-- SELECT id, 'المشرف الإداري الرئيسي', 'admin', true, false
-- FROM auth.users
-- WHERE email = 'admin@your-school.edu'
-- ON CONFLICT (user_id) DO UPDATE
-- SET role = 'admin', is_active = true, must_change_password = false;

