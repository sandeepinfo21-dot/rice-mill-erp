import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const action = body.action || "status";

    // Resolve default organization
    const { data: org, error: orgErr } = await admin
      .from("organizations")
      .select("id, name, demo_access_enabled")
      .limit(1)
      .single();

    if (orgErr || !org) {
      return jsonResponse({ error: "Organization not initialized" }, 500);
    }

    const { data: settings } = await admin
      .from("application_settings")
      .select("demo_login_allowed")
      .eq("organization_id", org.id)
      .single();

    const { data: roles } = await admin
      .from("roles")
      .select("id, slug, name, description")
      .eq("organization_id", org.id)
      .order("name");

    if (action === "status") {
      const { data: demoUsers } = await admin
        .from("user_profiles")
        .select("id, full_name, email, is_active, role_id, roles(slug, name)")
        .eq("organization_id", org.id)
        .eq("is_demo", true)
        .eq("is_active", true);

      return jsonResponse({
        demo_enabled: Boolean(settings?.demo_login_allowed ?? org.demo_access_enabled),
        organization_name: org.name,
        roles: roles || [],
        demo_accounts: (demoUsers || []).map((u: Record<string, unknown>) => ({
          id: u.id,
          full_name: u.full_name,
          email: u.email,
          role: u.roles,
        })),
      });
    }

    if (action === "create_demo") {
      const roleSlug = String(body.role_slug || "super_admin");
      const targetRole = (roles || []).find((r) => r.slug === roleSlug) || (roles || [])[0];
      if (!targetRole) {
        return jsonResponse({ error: "Requested role not found" }, 400);
      }

      const customEmail = body.email ? String(body.email).trim().toLowerCase() : "";
      const email = customEmail || `demo.${targetRole.slug}@srilakshmiricemill.in`;
      const password = body.password && String(body.password).length >= 6
        ? String(body.password)
        : `MillDemo@${targetRole.slug.slice(0, 4)}2026`;
      const fullName = body.full_name
        ? String(body.full_name).trim()
        : `Demo ${targetRole.name}`;

      // Enable demo access flags
      await admin.from("organizations").update({ demo_access_enabled: true }).eq("id", org.id);
      await admin.from("application_settings").update({ demo_login_allowed: true }).eq("organization_id", org.id);

      // Check if user already exists in auth
      const { data: existingList } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const existingAuth = existingList?.users?.find((u) => u.email?.toLowerCase() === email);

      let userId: string;
      if (existingAuth) {
        // Only update if existing profile is a demo account (never overwrite real non-demo users!)
        const { data: prof } = await admin
          .from("user_profiles")
          .select("is_demo")
          .eq("id", existingAuth.id)
          .maybeSingle();

        if (prof && prof.is_demo === false) {
          return jsonResponse({ error: "Email belongs to a permanent staff account" }, 403);
        }

        const { data: updated, error: updErr } = await admin.auth.admin.updateUserById(existingAuth.id, {
          password,
          email_confirm: true,
          ban_duration: "none",
          user_metadata: { full_name: fullName },
        });
        if (updErr || !updated.user) {
          return jsonResponse({ error: updErr?.message || "Failed to refresh demo user" }, 500);
        }
        userId = updated.user.id;
      } else {
        const { data: created, error: crtErr } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        });
        if (crtErr || !created.user) {
          return jsonResponse({ error: crtErr?.message || "Failed to create demo user" }, 500);
        }
        userId = created.user.id;
      }

      const { error: profErr } = await admin.from("user_profiles").upsert({
        id: userId,
        organization_id: org.id,
        role_id: targetRole.id,
        full_name: fullName,
        email,
        preferred_language: "en",
        is_active: true,
        is_demo: true,
      });

      if (profErr) {
        return jsonResponse({ error: profErr.message }, 500);
      }

      await admin.from("audit_logs").insert({
        organization_id: org.id,
        user_email: email,
        action: "create_demo_access",
        module: "admin",
        record_id: userId,
        new_values: { role: targetRole.slug, email },
        reason: "Presentation demo login provisioned",
      });

      return jsonResponse({
        success: true,
        demo_enabled: true,
        credentials: {
          email,
          password,
          role_slug: targetRole.slug,
          role_name: targetRole.name,
          full_name: fullName,
        },
      });
    }

    if (action === "remove_demo") {
      // Disable demo mode and delete/deactivate all demo accounts ONLY
      await admin.from("organizations").update({ demo_access_enabled: false }).eq("id", org.id);
      await admin.from("application_settings").update({ demo_login_allowed: false }).eq("organization_id", org.id);

      const { data: demoProfiles } = await admin
        .from("user_profiles")
        .select("id, email")
        .eq("organization_id", org.id)
        .eq("is_demo", true);

      let removedCount = 0;
      for (const dp of demoProfiles || []) {
        await admin.from("user_profiles").update({ is_active: false }).eq("id", dp.id);
        await admin.auth.admin.deleteUser(dp.id).catch(() => null);
        removedCount++;
      }

      await admin.from("audit_logs").insert({
        organization_id: org.id,
        user_email: "presenter",
        action: "remove_demo_access",
        module: "admin",
        new_values: { removed_count: removedCount },
        reason: "Presentation demo access removed/revoked",
      });

      return jsonResponse({
        success: true,
        demo_enabled: false,
        removed_count: removedCount,
      });
    }

    // Authenticated Admin-only actions
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authorization required" }, 401);
    }
    const token = authHeader.replace("Bearer ", "");
    const { data: callerData, error: callerErr } = await admin.auth.getUser(token);
    if (callerErr || !callerData.user) {
      return jsonResponse({ error: "Invalid session" }, 401);
    }

    const { data: callerProfile } = await admin
      .from("user_profiles")
      .select("organization_id, roles(slug)")
      .eq("id", callerData.user.id)
      .eq("is_active", true)
      .single();

    const callerRole = (callerProfile?.roles as { slug?: string } | null)?.slug;
    if (callerRole !== "super_admin") {
      return jsonResponse({ error: "Super Admin access required" }, 403);
    }

    if (action === "create_staff_user") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const fullName = String(body.full_name || "").trim();
      const roleId = String(body.role_id || "");
      const phone = body.phone ? String(body.phone) : null;

      if (!email || password.length < 6 || !fullName || !roleId) {
        return jsonResponse({ error: "Email, password (min 6 chars), full name, and role are required" }, 400);
      }

      const { data: created, error: crtErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (crtErr || !created.user) {
        return jsonResponse({ error: crtErr?.message || "Failed to create user" }, 400);
      }

      const { error: profErr } = await admin.from("user_profiles").insert({
        id: created.user.id,
        organization_id: callerProfile.organization_id,
        role_id: roleId,
        full_name: fullName,
        email,
        phone,
        is_active: true,
        is_demo: false,
      });

      if (profErr) {
        return jsonResponse({ error: profErr.message }, 400);
      }

      return jsonResponse({ success: true, user_id: created.user.id });
    }

    if (action === "toggle_user_active") {
      const targetUserId = String(body.user_id || "");
      const isActive = Boolean(body.is_active);
      if (!targetUserId || targetUserId === callerData.user.id) {
        return jsonResponse({ error: "Cannot deactivate your own account" }, 400);
      }
      await admin
        .from("user_profiles")
        .update({ is_active: isActive })
        .eq("id", targetUserId)
        .eq("organization_id", callerProfile.organization_id);

      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: "Unknown action" }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Server error" }, 500);
  }
});
