-- Migration 006: Presentation Demo Access & Admin User Management RPCs (strictly public schema)

CREATE OR REPLACE FUNCTION public.rpc_presentation_demo(
  p_action text,
  p_role_slug text DEFAULT 'super_admin',
  p_email text DEFAULT NULL,
  p_full_name text DEFAULT NULL,
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org record;
  v_demo_allowed boolean;
  v_roles jsonb;
  v_demos jsonb;
  v_role record;
  v_removed int := 0;
  v_existing_is_demo boolean;
BEGIN
  SELECT id, name, demo_access_enabled INTO v_org FROM public.organizations LIMIT 1;
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Organization not initialized';
  END IF;

  SELECT demo_login_allowed INTO v_demo_allowed
  FROM public.application_settings WHERE organization_id = v_org.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'description', description) ORDER BY name), '[]'::jsonb)
  INTO v_roles
  FROM public.roles WHERE organization_id = v_org.id;

  IF p_action = 'status' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', up.id,
      'full_name', up.full_name,
      'email', up.email,
      'role_slug', r.slug,
      'role_name', r.name
    )), '[]'::jsonb)
    INTO v_demos
    FROM public.user_profiles up
    JOIN public.roles r ON r.id = up.role_id
    WHERE up.organization_id = v_org.id AND up.is_demo = true AND up.is_active = true;

    RETURN jsonb_build_object(
      'demo_enabled', COALESCE(v_demo_allowed, v_org.demo_access_enabled),
      'organization_name', v_org.name,
      'roles', v_roles,
      'demo_accounts', v_demos
    );
  END IF;

  IF p_action = 'enable_demo_mode' THEN
    UPDATE public.organizations SET demo_access_enabled = true WHERE id = v_org.id;
    UPDATE public.application_settings SET demo_login_allowed = true WHERE organization_id = v_org.id;
    RETURN jsonb_build_object('success', true, 'demo_enabled', true);
  END IF;

  IF p_action = 'attach_demo' THEN
    IF p_user_id IS NULL OR NULLIF(trim(p_email), '') IS NULL THEN
      RAISE EXCEPTION 'User ID and email required';
    END IF;

    SELECT is_demo INTO v_existing_is_demo FROM public.user_profiles WHERE id = p_user_id;
    IF v_existing_is_demo IS NOT NULL AND v_existing_is_demo = false THEN
      RAISE EXCEPTION 'Cannot convert a permanent staff account into a demo account';
    END IF;

    SELECT * INTO v_role FROM public.roles WHERE organization_id = v_org.id AND slug = COALESCE(p_role_slug, 'super_admin') LIMIT 1;
    IF v_role IS NULL THEN
      SELECT * INTO v_role FROM public.roles WHERE organization_id = v_org.id LIMIT 1;
    END IF;

    UPDATE public.organizations SET demo_access_enabled = true WHERE id = v_org.id;
    UPDATE public.application_settings SET demo_login_allowed = true WHERE organization_id = v_org.id;

    INSERT INTO public.user_profiles (id, organization_id, role_id, full_name, email, preferred_language, is_active, is_demo)
    VALUES (
      p_user_id, v_org.id, v_role.id,
      COALESCE(NULLIF(trim(p_full_name), ''), 'Demo ' || v_role.name),
      lower(trim(p_email)), 'en', true, true
    )
    ON CONFLICT (id) DO UPDATE SET
      role_id = EXCLUDED.role_id,
      full_name = EXCLUDED.full_name,
      is_active = true,
      is_demo = true;

    INSERT INTO public.audit_logs (organization_id, user_id, user_email, action, module, record_id, new_values, reason)
    VALUES (v_org.id, p_user_id, lower(trim(p_email)), 'create_demo_access', 'admin', p_user_id,
      jsonb_build_object('role', v_role.slug, 'email', lower(trim(p_email))), 'Presentation demo login created');

    RETURN jsonb_build_object(
      'success', true,
      'demo_enabled', true,
      'role_slug', v_role.slug,
      'role_name', v_role.name
    );
  END IF;

  IF p_action = 'remove_demo' THEN
    UPDATE public.organizations SET demo_access_enabled = false WHERE id = v_org.id;
    UPDATE public.application_settings SET demo_login_allowed = false WHERE organization_id = v_org.id;

    WITH deactivated AS (
      UPDATE public.user_profiles
      SET is_active = false
      WHERE organization_id = v_org.id AND is_demo = true AND is_active = true
      RETURNING id
    )
    SELECT count(*) INTO v_removed FROM deactivated;

    INSERT INTO public.audit_logs (organization_id, user_email, action, module, new_values, reason)
    VALUES (v_org.id, 'presenter', 'remove_demo_access', 'admin', jsonb_build_object('removed_count', v_removed), 'Presentation demo access removed');

    RETURN jsonb_build_object('success', true, 'demo_enabled', false, 'removed_count', v_removed);
  END IF;

  RAISE EXCEPTION 'Unknown demo action: %', p_action;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_presentation_demo(text, text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_presentation_demo(text, text, text, text, uuid) TO anon, authenticated;

-- Admin-only staff user attachment
CREATE OR REPLACE FUNCTION public.rpc_admin_attach_staff_user(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_role_id uuid,
  p_phone text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_id uuid := public.current_org_id();
BEGIN
  IF (SELECT auth.uid()) IS NULL OR v_org_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF public.current_role_slug() <> 'super_admin' THEN RAISE EXCEPTION 'Super Admin access required'; END IF;

  INSERT INTO public.user_profiles (id, organization_id, role_id, full_name, email, phone, is_active, is_demo)
  VALUES (p_user_id, v_org_id, p_role_id, trim(p_full_name), lower(trim(p_email)), p_phone, true, false)
  ON CONFLICT (id) DO UPDATE SET
    role_id = EXCLUDED.role_id,
    full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone,
    is_active = true;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_admin_attach_staff_user(uuid, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_attach_staff_user(uuid, text, text, uuid, text) TO authenticated;

-- Fetch current user's profile, org, role, and permission keys
CREATE OR REPLACE FUNCTION public.rpc_get_my_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_profile record;
  v_org record;
  v_perms text[];
  v_demo_allowed boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT up.*, r.slug AS role_slug, r.name AS role_name
  INTO v_profile
  FROM public.user_profiles up
  JOIN public.roles r ON r.id = up.role_id
  WHERE up.id = v_uid AND up.is_active = true;

  IF v_profile IS NULL THEN
    RETURN jsonb_build_object('authenticated', false, 'reason', 'Profile inactive or removed');
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = v_profile.organization_id;
  SELECT demo_login_allowed INTO v_demo_allowed FROM public.application_settings WHERE organization_id = v_profile.organization_id;

  IF v_profile.is_demo AND NOT COALESCE(v_demo_allowed, v_org.demo_access_enabled) THEN
    RETURN jsonb_build_object('authenticated', false, 'reason', 'Demo presentation access has been removed');
  END IF;

  IF v_profile.role_slug = 'super_admin' THEN
    SELECT array_agg(module || ':' || action) INTO v_perms FROM public.permissions;
  ELSE
    SELECT COALESCE(array_agg(p.module || ':' || p.action), ARRAY[]::text[])
    INTO v_perms
    FROM public.role_permissions rp
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = v_profile.role_id;
  END IF;

  RETURN jsonb_build_object(
    'authenticated', true,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'full_name', v_profile.full_name,
      'email', v_profile.email,
      'phone', v_profile.phone,
      'preferred_language', v_profile.preferred_language,
      'is_demo', v_profile.is_demo,
      'role_id', v_profile.role_id,
      'role_slug', v_profile.role_slug,
      'role_name', v_profile.role_name
    ),
    'organization', to_jsonb(v_org),
    'permissions', COALESCE(v_perms, ARRAY[]::text[])
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_get_my_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_get_my_context() TO authenticated;
