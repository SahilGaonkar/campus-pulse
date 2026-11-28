import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';

import type { Profile } from '../lib/database.types';
import { supabase } from '../lib/supabase';

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  refreshProfile: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<{ userId: string; message: string } | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const userId = session?.user.id;

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setInitializing(false);
    });

    if (Platform.OS === 'web') return () => subscription.unsubscribe();

    const updateRefresh = (state: string) => {
      if (state === 'active') void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    };
    updateRefresh(AppState.currentState);
    const listener = AppState.addEventListener('change', updateRefresh);

    return () => {
      subscription.unsubscribe();
      listener.remove();
      void supabase.auth.stopAutoRefresh();
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setProfileError(null);
      return;
    }

    let active = true;
    const loadProfile = async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
      if (!active) return;
      if (error) setProfileError({ userId, message: error.message });
      else {
        setProfile(data);
        setProfileError(null);
      }
    };

    setProfileError(null);
    void loadProfile();
    const channel = supabase.channel(`profile:${userId}:${refreshCount}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}`,
      }, () => { void loadProfile(); })
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [userId, refreshCount]);

  const currentProfile = profile?.id === userId ? profile : null;
  const error = profileError?.userId === userId ? profileError?.message ?? null : null;
  return (
    <AuthContext.Provider value={{
      session, profile: currentProfile, error,
      loading: initializing || Boolean(userId && !currentProfile && !error),
      refreshProfile: () => setRefreshCount((count) => count + 1),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth requires AuthProvider.');
  return context;
}

export function canPublish(profile: Profile | null) {
  return Boolean(profile?.is_verified && profile.role !== 'student');
}
