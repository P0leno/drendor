import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../api/client';
import { UserProfile } from '../api/types';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  loginWithToken: (token: string, userHint?: UserProfile) => Promise<void>;
  refreshUser: () => Promise<void>;
  setUserDirect: (u: UserProfile) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  loading: true,
  loginWithToken: async () => {},
  refreshUser: async () => {},
  setUserDirect: () => {},
  logout: () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(getStoredToken()));

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await api.getMe();
      setUser(profile);
    } catch {
      setStoredToken(null);
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const loginWithToken = useCallback(async (newToken: string, userHint?: UserProfile) => {
    setStoredToken(newToken);
    setToken(newToken);
    if (userHint) {
      setUser(userHint);
      setLoading(false);
    }
    try {
      const fresh = await api.getMe();
      setUser(fresh);
    } catch {
      // keep userHint if /auth/me not yet populated
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  const setUserDirect = useCallback((u: UserProfile) => {
    setUser(u);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, loginWithToken, refreshUser, setUserDirect, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
