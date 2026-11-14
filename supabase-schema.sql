-- ==============================================================================
-- Live School Dismissal System (Nidaa) - Multi-School Supabase SQL Migration
-- نظام متابعة انصراف الطلاب المباشر (نداء) - مخطط التحديث متعدد المدارس وسياسات الأمان
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. جدول المدارس المستقلة (schools)
-- يحتوي كل سجل على اسم المدرسة، الرابط المختصر (slug)، الشعار (logo_url)، والبوابات
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sub_title TEXT NOT NULL DEFAULT 'نظام متابعة انصراف الطلاب المباشر',
    logo_url TEXT,
    gates JSONB NOT NULL DEFAULT '["البوابة الرئيسية", "البوابة رقم 2 (الساحة الشرقية)", "بوابة الروضة والصفوف المبكرة", "بوابة مسار الحافلات"]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schools_slug ON public.schools(slug);
CREATE INDEX IF NOT EXISTS idx_schools_is_active ON public.schools(is_active);

-- دالة تحديث updated_at تلقائياً
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_schools_updated_at ON public.schools;
CREATE TRIGGER trigger_schools_updated_at
    BEFORE UPDATE ON public.schools
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- إنشاء المدرسة الافتراضية الرئيسية إذا لم تكن موجودة (مع الحفاظ على اسم المدرسة من settings إن وجد)
INSERT INTO public.schools (slug, name, sub_title, gates, is_active)
VALUES (
    'main',
    'موقع Nidaa',
    'نظام متابعة انصراف الطلاب المباشر',
    '["البوابة الرئيسية", "البوابة رقم 2 (الساحة الشرقية)", "بوابة الروضة والصفوف المبكرة", "بوابة مسار الحافلات"]'::jsonb,
    true
)
ON CONFLICT (slug) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. جدول الإعلانات (announcements) - إضافة school_id و created_by بأمان
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_default_school_id UUID;
BEGIN
    SELECT id INTO v_default_school_id FROM public.schools WHERE slug = 'main' LIMIT 1;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'announcements'
          AND column_name = 'created_by'
    ) THEN
        ALTER TABLE public.announcements
        ADD COLUMN created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'announcements'
          AND column_name = 'school_id'
    ) THEN
        ALTER TABLE public.announcements
        ADD COLUMN school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE;
    END IF;

    IF v_default_school_id IS NOT NULL THEN
        UPDATE public.announcements
        SET school_id = v_default_school_id
        WHERE school_id IS NULL;
    END IF;
END $$;

-- فهارس الأداء على جدول announcements
CREATE INDEX IF NOT EXISTS idx_announcements_is_active ON public.announcements(is_active);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_announcements_school_id ON public.announcements(school_id);
CREATE INDEX IF NOT EXISTS idx_announcements_school_active ON public.announcements(school_id, is_active, created_at DESC);

-- ------------------------------------------------------------------------------
-- 3. جدول profiles المرتبط بـ auth.users و schools
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'sender')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    must_change_password BOOLEAN NOT NULL DEFAULT true,
    school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
    is_super_admin BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- إضافة الأعمدة المفقودة للجداول الموجودة مسبقاً وتعبئة البيانات بأمان
DO $$
DECLARE
    v_default_school_id UUID;
    v_has_super_admin BOOLEAN;
BEGIN
    SELECT id INTO v_default_school_id FROM public.schools WHERE slug = 'main' LIMIT 1;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'profiles'
          AND column_name = 'email'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN email TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'profiles'
          AND column_name = 'school_id'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'profiles'
          AND column_name = 'is_super_admin'
    ) THEN
        ALTER TABLE public.profiles ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT false;
    END IF;

    IF v_default_school_id IS NOT NULL THEN
        UPDATE public.profiles
        SET school_id = v_default_school_id
        WHERE school_id IS NULL;
    END IF;

    SELECT EXISTS(SELECT 1 FROM public.profiles WHERE is_super_admin = true) INTO v_has_super_admin;
    IF NOT v_has_super_admin THEN
        UPDATE public.profiles
        SET is_super_admin = true
        WHERE role = 'admin' AND is_active = true;
    END IF;
END $$;

-- فهارس جدول profiles
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON public.profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_is_active ON public.profiles(is_active);
CREATE INDEX IF NOT EXISTS idx_profiles_school_id ON public.profiles(school_id);

DROP TRIGGER IF EXISTS trigger_profiles_updated_at ON public.profiles;
CREATE TRIGGER trigger_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 4. إزالة أي Trigger أو دالة تعتمد على metadata المستخدم (حماية أمنية)
-- ------------------------------------------------------------------------------
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_auth_user();

-- ------------------------------------------------------------------------------
-- 5. دوال التحقق من الصلاحيات وعزل المدارس (Zero RLS Recursion عبر SET row_security = off)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET row_security = off
STABLE
AS $$
  SELECT school_id
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET row_security = off
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT role = 'admin' AND is_active = true AND is_super_admin = true
      FROM public.profiles
      WHERE user_id = auth.uid()
      LIMIT 1
    ),
    false
  );
$$;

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
-- 6. حماية الحقول الحساسة في جدول profiles
-- ------------------------------------------------------------------------------
GRANT ALL ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT ALL ON public.schools TO authenticated;
GRANT ALL ON public.schools TO service_role;
GRANT SELECT ON public.schools TO anon;

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
    -- إذا كان المنفّذ Super Admin أو Service Role، يُسمح بجميع التعديلات
    IF public.is_super_admin()
       OR current_user = 'service_role'
       OR coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role' THEN
        NEW.updated_at = now();
        RETURN NEW;
    END IF;

    -- مشرف المدرسة العادي لا يمكنه تصعيد نفسه أو تغيير مدرسته أو تعديل مستخدم من مدرسة أخرى
    IF public.is_admin() THEN
        IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
            RAISE EXCEPTION 'Security error: is_super_admin cannot be modified.';
        END IF;
        IF NEW.school_id IS DISTINCT FROM OLD.school_id THEN
            RAISE EXCEPTION 'Security error: school_id cannot be reassigned by school admin.';
        END IF;
        IF OLD.school_id IS DISTINCT FROM public.current_user_school_id() THEN
            RAISE EXCEPTION 'Security error: cannot modify staff from another school.';
        END IF;
        NEW.updated_at = now();
        RETURN NEW;
    END IF;

    -- المستخدم العادي (Sender): يُحظر عليه تعديل الحقول الحساسة
    IF NEW.user_id <> OLD.user_id THEN
        RAISE EXCEPTION 'Security error: user_id cannot be modified.';
    END IF;

    IF NEW.role <> OLD.role THEN
        RAISE EXCEPTION 'Security error: role cannot be modified or escalated.';
    END IF;

    IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
        RAISE EXCEPTION 'Security error: is_super_admin cannot be modified.';
    END IF;

    IF NEW.school_id IS DISTINCT FROM OLD.school_id THEN
        RAISE EXCEPTION 'Security error: school_id cannot be modified.';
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
-- 7. سياسات Row Level Security (RLS) لجدول schools
-- ------------------------------------------------------------------------------
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "schools_public_read" ON public.schools;
DROP POLICY IF EXISTS "schools_super_admin_insert" ON public.schools;
DROP POLICY IF EXISTS "schools_admin_update" ON public.schools;
DROP POLICY IF EXISTS "schools_super_admin_delete" ON public.schools;

-- القراءة العامة: الزوار يقرؤون المدارس النشطة، والمشرف العام يقرأ الجميع
CREATE POLICY "schools_public_read"
    ON public.schools
    FOR SELECT
    TO anon, authenticated
    USING (is_active = true OR public.is_super_admin() OR id = public.current_user_school_id());

-- الإضافة: المشرف العام فقط
CREATE POLICY "schools_super_admin_insert"
    ON public.schools
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_super_admin());

-- التعديل: المشرف العام أو مشرف المدرسة نفسه (تعديل الاسم والشعار والبوابات)
CREATE POLICY "schools_admin_update"
    ON public.schools
    FOR UPDATE
    TO authenticated
    USING (public.is_super_admin() OR (public.is_admin() AND id = public.current_user_school_id()))
    WITH CHECK (public.is_super_admin() OR (public.is_admin() AND id = public.current_user_school_id()));

-- الحذف: المشرف العام فقط (ولا تحذف المدرسة الرئيسية)
CREATE POLICY "schools_super_admin_delete"
    ON public.schools
    FOR DELETE
    TO authenticated
    USING (public.is_super_admin() AND slug <> 'main');

-- ------------------------------------------------------------------------------
-- 8. سياسات Row Level Security (RLS) لجدول profiles (معزولة حسب المدرسة)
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

-- 2) القراءة: المشرف العام يقرأ الجميع، ومشرف المدرسة يقرأ كادر مدرسته فقط
CREATE POLICY "profiles_admin_select_all"
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_admin() AND school_id = public.current_user_school_id())
    );

-- 3) الإضافة: المشرف العام لأي مدرسة، أو مشرف المدرسة لإضافة مرسل في مدرسته فقط
CREATE POLICY "profiles_admin_insert"
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR (
            public.is_admin()
            AND school_id = public.current_user_school_id()
            AND role = 'sender'
            AND is_super_admin = false
        )
    );

-- 4) تعديل المشرف: المشرف العام أو مشرف نفس المدرسة
CREATE POLICY "profiles_admin_update"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_admin() AND school_id = public.current_user_school_id())
    )
    WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND school_id = public.current_user_school_id())
    );

-- 5) تعديل المستخدم لنفسه
CREATE POLICY "profiles_self_update"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid() AND NOT public.is_admin())
    WITH CHECK (user_id = auth.uid());

-- 6) الحذف: المشرف العام أو مشرف نفس المدرسة (لغير المشرف العام)
CREATE POLICY "profiles_admin_delete"
    ON public.profiles
    FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_admin() AND school_id = public.current_user_school_id() AND is_super_admin = false)
    );

-- ------------------------------------------------------------------------------
-- 9. سياسات Row Level Security (RLS) لجدول announcements (معزولة حسب المدرسة)
-- ------------------------------------------------------------------------------
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_read_active" ON public.announcements;
DROP POLICY IF EXISTS "announcements_read_history" ON public.announcements;
DROP POLICY IF EXISTS "announcements_insert_policy" ON public.announcements;
DROP POLICY IF EXISTS "announcements_update_policy" ON public.announcements;
DROP POLICY IF EXISTS "announcements_delete_policy" ON public.announcements;

-- 1) القراءة العامة: أولياء الأمور والزوار يقرؤون الإعلان النشط فقط (يتم التصفية بـ school_id في الاستعلام)
CREATE POLICY "announcements_read_active"
    ON public.announcements
    FOR SELECT
    TO anon, authenticated
    USING (is_active = true);

-- 2) قراءة السجل الكامل: للمشرف العام أو كادر نفس المدرسة فقط
CREATE POLICY "announcements_read_history"
    ON public.announcements
    FOR SELECT
    TO authenticated
    USING (
        public.is_super_admin()
        OR ((public.is_active_staff() OR public.is_admin()) AND school_id = public.current_user_school_id())
    );

-- 3) النشر (INSERT)
CREATE POLICY "announcements_insert_policy"
    ON public.announcements
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_super_admin()
        OR ((public.is_active_staff() OR public.is_admin()) AND school_id = public.current_user_school_id())
    );

-- 4) التعديل/الإنهاء (UPDATE)
CREATE POLICY "announcements_update_policy"
    ON public.announcements
    FOR UPDATE
    TO authenticated
    USING (
        public.is_super_admin()
        OR ((public.is_active_staff() OR public.is_admin()) AND school_id = public.current_user_school_id())
    )
    WITH CHECK (
        public.is_super_admin()
        OR ((public.is_active_staff() OR public.is_admin()) AND school_id = public.current_user_school_id())
    );

-- 5) الحذف (DELETE)
CREATE POLICY "announcements_delete_policy"
    ON public.announcements
    FOR DELETE
    TO authenticated
    USING (
        public.is_super_admin()
        OR (public.is_admin() AND school_id = public.current_user_school_id())
    );

-- ------------------------------------------------------------------------------
-- 10. دوال النشر الذري المحمية لكل مدرسة (Atomic Per-School Operations)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.publish_announcement(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.publish_announcement(TEXT, TEXT, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.publish_announcement(
    p_message TEXT,
    p_type TEXT,
    p_gate_name TEXT DEFAULT NULL,
    p_school_id UUID DEFAULT NULL
)
RETURNS public.announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
    v_target_school_id UUID;
    v_user_school_id UUID;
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

    v_user_school_id := public.current_user_school_id();

    IF public.is_super_admin() AND p_school_id IS NOT NULL THEN
        v_target_school_id := p_school_id;
    ELSE
        v_target_school_id := COALESCE(v_user_school_id, p_school_id);
    END IF;

    IF v_target_school_id IS NULL THEN
        SELECT id INTO v_target_school_id FROM public.schools WHERE slug = 'main' LIMIT 1;
    END IF;

    -- التحقق من عدم إرسال مرسل لإعلان مدرسة أخرى
    IF NOT public.is_super_admin() AND v_user_school_id IS NOT NULL AND v_target_school_id <> v_user_school_id THEN
        RAISE EXCEPTION 'Unauthorized: Cannot publish for another school.';
    END IF;

    -- تعطيل الإعلان النشط حالياً لهذه المدرسة فقط
    UPDATE public.announcements
    SET is_active = false
    WHERE is_active = true
      AND (school_id = v_target_school_id OR school_id IS NULL);

    -- إدراج الإعلان الجديد ذرياً للمدرسة المحددة
    INSERT INTO public.announcements (
        message,
        type,
        is_active,
        created_at,
        created_by,
        gate_name,
        school_id
    )
    VALUES (
        trim(p_message),
        p_type,
        true,
        now(),
        auth.uid(),
        p_gate_name,
        v_target_school_id
    )
    RETURNING * INTO v_new_record;

    RETURN v_new_record;
END;
$$;

DROP FUNCTION IF EXISTS public.end_active_announcement();
DROP FUNCTION IF EXISTS public.end_active_announcement(UUID);

CREATE OR REPLACE FUNCTION public.end_active_announcement(
    p_school_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
    v_target_school_id UUID;
    v_user_school_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF NOT (public.is_active_staff() OR public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Account is inactive or password change is required.';
    END IF;

    v_user_school_id := public.current_user_school_id();

    IF public.is_super_admin() AND p_school_id IS NOT NULL THEN
        v_target_school_id := p_school_id;
    ELSE
        v_target_school_id := COALESCE(v_user_school_id, p_school_id);
    END IF;

    IF v_target_school_id IS NULL THEN
        SELECT id INTO v_target_school_id FROM public.schools WHERE slug = 'main' LIMIT 1;
    END IF;

    IF NOT public.is_super_admin() AND v_user_school_id IS NOT NULL AND v_target_school_id <> v_user_school_id THEN
        RAISE EXCEPTION 'Unauthorized: Cannot end announcement for another school.';
    END IF;

    UPDATE public.announcements
    SET is_active = false
    WHERE is_active = true
      AND (school_id = v_target_school_id OR school_id IS NULL);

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
DECLARE
    v_target_school UUID;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can reset passwords.';
    END IF;

    IF NOT public.is_super_admin() THEN
        SELECT school_id INTO v_target_school FROM public.profiles WHERE user_id = target_user_id LIMIT 1;
        IF v_target_school IS DISTINCT FROM public.current_user_school_id() THEN
            RAISE EXCEPTION 'Unauthorized: Cannot reset password for another school.';
        END IF;
    END IF;

    IF length(new_password) < 6 THEN
        RAISE EXCEPTION 'Password must be at least 6 characters.';
    END IF;

    UPDATE auth.users
    SET encrypted_password = crypt(new_password, gen_salt('bf')),
        updated_at = now()
    WHERE id = target_user_id;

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
DECLARE
    v_target_school UUID;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can delete accounts.';
    END IF;

    IF target_user_id = auth.uid() THEN
        RAISE EXCEPTION 'Cannot delete yourself.';
    END IF;

    IF NOT public.is_super_admin() THEN
        SELECT school_id INTO v_target_school FROM public.profiles WHERE user_id = target_user_id LIMIT 1;
        IF v_target_school IS DISTINCT FROM public.current_user_school_id() THEN
            RAISE EXCEPTION 'Unauthorized: Cannot delete staff from another school.';
        END IF;
    END IF;

    DELETE FROM public.profiles WHERE user_id = target_user_id;
    DELETE FROM auth.users WHERE id = target_user_id;

    RETURN true;
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. تفعيل البث اللحظي لجدولي announcements و schools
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

    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'schools'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.schools;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 12. مخزن شعارات المدارس (Supabase Storage Bucket: school-logos)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('school-logos', 'school-logos', true)
    ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

DO $$
BEGIN
    DROP POLICY IF EXISTS "school_logos_public_read" ON storage.objects;
    DROP POLICY IF EXISTS "school_logos_admin_upload" ON storage.objects;
    DROP POLICY IF EXISTS "school_logos_admin_update" ON storage.objects;
    DROP POLICY IF EXISTS "school_logos_admin_delete" ON storage.objects;

    CREATE POLICY "school_logos_public_read"
        ON storage.objects FOR SELECT
        TO public
        USING (bucket_id = 'school-logos');

    CREATE POLICY "school_logos_admin_upload"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (bucket_id = 'school-logos' AND public.is_admin());

    CREATE POLICY "school_logos_admin_update"
        ON storage.objects FOR UPDATE
        TO authenticated
        USING (bucket_id = 'school-logos' AND public.is_admin());

    CREATE POLICY "school_logos_admin_delete"
        ON storage.objects FOR DELETE
        TO authenticated
        USING (bucket_id = 'school-logos' AND public.is_admin());
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- ------------------------------------------------------------------------------
-- 13. جدول settings (يبقى للتوافق العكسي ومزامنة المدرسة الرئيسية)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_settings_key ON public.settings(key);
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_public_read" ON public.settings;
DROP POLICY IF EXISTS "settings_admin_insert" ON public.settings;
DROP POLICY IF EXISTS "settings_admin_update" ON public.settings;

CREATE POLICY "settings_public_read"
    ON public.settings
    FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE POLICY "settings_admin_insert"
    ON public.settings
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin());

CREATE POLICY "settings_admin_update"
    ON public.settings
    FOR UPDATE
    TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

INSERT INTO public.settings (key, value)
VALUES (
    'school_info',
    '{
        "name": "موقع Nidaa",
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
