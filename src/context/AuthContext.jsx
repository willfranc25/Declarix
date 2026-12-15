import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import useInvoiceStore from '../store/invoiceStore';
import useUploadQueueStore from '../store/uploadQueueStore';
import { clearActiveOrganization } from '../services/organizationService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (!supabase) {
      // Sin credenciales Supabase: modo local sin autenticación remota
      setLoading(false);
      return;
    }

    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    }).catch(() => setLoading(false));

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') setRecovering(false);
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const noClientError = { data: null, error: new Error('Supabase no está configurado (.env)') };

  const login = async (email, password) => {
    if (!supabase) return noClientError;
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { data, error };
  };

  const loginWithMagicLink = async (email) => {
    if (!supabase) return noClientError;
    const { data, error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: window.location.origin,
      },
    });
    return { data, error };
  };

  const logout = async () => {
    if ('caches' in window) {
      await Promise.all(['supabase-api','supabase-images'].map(name=>caches.delete(name)));
    }
    clearActiveOrganization();
    useInvoiceStore.getState().reset();
    useUploadQueueStore.getState().reset();
    if (!supabase) return { error: null };
    const { error } = await supabase.auth.signOut();
    return { error };
  };

  const resetPassword = async (email) => {
    if (!supabase) return noClientError;
    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { data, error };
  };

  const updatePassword = async (newPassword) => {
    if (!supabase) return noClientError;
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) setRecovering(false);
    return { data, error };
  };

  const value = {
    user,
    session,
    loading,
    recovering,
    login,
    loginWithMagicLink,
    logout,
    resetPassword,
    updatePassword,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
