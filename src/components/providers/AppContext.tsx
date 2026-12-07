'use client';

import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {type FileConvertApi, type MeResponse, type UsageResponse} from '@/contracts/api';
import {getFileConvertApi} from '@/lib/api/client';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  api: FileConvertApi;
  usage: UsageResponse | null;
  me: MeResponse | null;
  isLoadingSession: boolean;
  refreshUsage: () => Promise<void>;
  refreshMe: () => Promise<void>;
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({children}: {children: React.ReactNode}) {
  const api = useMemo(() => getFileConvertApi(), []);
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), {id, ...toast}]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const nextUsage = await api.getUsage();
      setUsage(nextUsage);
    } catch {
      // Keep previous usage if transient error occurs
    }
  }, [api]);

  const refreshMe = useCallback(async () => {
    try {
      const nextMe = await api.getMe();
      setMe(nextMe);
    } catch {
      // Keep guest default
    }
  }, [api]);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        await api.ensureGuestSession();
        const [u, m] = await Promise.all([api.getUsage(), api.getMe()]);
        if (!active) return;
        setUsage(u);
        setMe(m);
      } finally {
        if (active) setIsLoadingSession(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [api]);

  const value = useMemo<AppContextValue>(
    () => ({
      api,
      usage,
      me,
      isLoadingSession,
      refreshUsage,
      refreshMe,
      toasts,
      addToast,
      dismissToast,
    }),
    [api, usage, me, isLoadingSession, refreshUsage, refreshMe, toasts, addToast, dismissToast],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
