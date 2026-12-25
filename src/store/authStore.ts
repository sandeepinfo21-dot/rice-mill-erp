import { create } from 'zustand';
import { supabase, DEMO_PRESENTER_EMAIL, DEMO_PRESENTER_PASS } from '@/lib/supabase';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  preferred_language: 'en' | 'te' | 'hi';
  is_demo: boolean;
  role_id: string;
  role_slug: string;
  role_name: string;
}

export interface Organization {
  id: string;
  name: string;
  legal_name?: string;
  gstin?: string;
  pan?: string;
  address?: string;
  city?: string;
  state?: string;
  phone?: string;
  email?: string;
  demo_access_enabled: boolean;
}

interface AuthState {
  loading: boolean;
  initialized: boolean;
  profile: UserProfile | null;
  organization: Organization | null;
  permissions: string[];
  error: string | null;
  initialize: () => Promise<void>;
  refreshContext: () => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  createAndEnterDemo: (roleSlug: string, displayName?: string) => Promise<{ ok: boolean; error?: string }>;
  removeDemoAccess: () => Promise<{ ok: boolean; error?: string }>;
  hasPermission: (module: string, action?: string) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  loading: true,
  initialized: false,
  profile: null,
  organization: null,
  permissions: [],
  error: null,

  initialize: async () => {
    set({ loading: true });
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        await get().refreshContext();
      } else {
        set({ profile: null, organization: null, permissions: [] });
      }
    } catch {
      set({ profile: null, organization: null, permissions: [] });
    } finally {
      set({ loading: false, initialized: true });
    }

    supabase.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_OUT') {
        set({ profile: null, organization: null, permissions: [], loading: false });
      }
    });
  },

  refreshContext: async () => {
    const { data, error } = await supabase.rpc('rpc_get_my_context');
    if (error || !data || !data.authenticated) {
      await supabase.auth.signOut().catch(() => null);
      set({
        profile: null,
        organization: null,
        permissions: [],
        error: data?.reason || error?.message || null,
      });
      return false;
    }
    set({
      profile: data.profile,
      organization: data.organization,
      permissions: data.permissions || [],
      error: null,
    });
    return true;
  },

  signIn: async (email, password) => {
    set({ loading: true, error: null });
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      set({ loading: false, error: error.message });
      return { ok: false, error: error.message };
    }
    const ok = await get().refreshContext();
    set({ loading: false });
    if (!ok) {
      return { ok: false, error: get().error || 'Account is inactive or access was removed.' };
    }
    return { ok: true };
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({ profile: null, organization: null, permissions: [], error: null });
  },

  createAndEnterDemo: async (roleSlug, displayName) => {
    set({ loading: true, error: null });
    try {
      // Sign in using the confirmed presentation demo Auth user, then activate & attach the chosen role
      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: DEMO_PRESENTER_EMAIL,
        password: DEMO_PRESENTER_PASS,
      });
      if (authErr || !authData.user) {
        set({ loading: false, error: authErr?.message || 'Unable to initialize demo session' });
        return { ok: false, error: authErr?.message || 'Unable to initialize demo session' };
      }

      const { error: rpcErr } = await supabase.rpc('rpc_presentation_demo', {
        p_action: 'attach_demo',
        p_role_slug: roleSlug,
        p_email: DEMO_PRESENTER_EMAIL,
        p_full_name: displayName || `Demo (${roleSlug.replace(/_/g, ' ')})`,
        p_user_id: authData.user.id,
      });
      if (rpcErr) {
        set({ loading: false, error: rpcErr.message });
        return { ok: false, error: rpcErr.message };
      }

      const ok = await get().refreshContext();
      set({ loading: false });
      return ok ? { ok: true } : { ok: false, error: 'Failed to load demo workspace' };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Demo login failed';
      set({ loading: false, error: msg });
      return { ok: false, error: msg };
    }
  },

  removeDemoAccess: async () => {
    const { error } = await supabase.rpc('rpc_presentation_demo', { p_action: 'remove_demo' });
    if (error) return { ok: false, error: error.message };
    if (get().profile?.is_demo) {
      await get().signOut();
    }
    return { ok: true };
  },

  hasPermission: (module, action = 'view') => {
    const { profile, permissions } = get();
    if (!profile) return false;
    if (profile.role_slug === 'super_admin') return true;
    return permissions.includes(`${module}:${action}`);
  },
}));
