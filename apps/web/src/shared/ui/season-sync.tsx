'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  resolveSeason,
  seasonPreferenceCookie,
  watchSeason,
  type SeasonPreference
} from '../styles/season';

const SeasonContext = createContext<{
  preference: SeasonPreference;
  setPreference: (preference: SeasonPreference) => void;
} | null>(null);

export function useSeasonTheme() {
  const context = useContext(SeasonContext);
  if (!context) throw new Error('SeasonProvider is required');
  return context;
}

export function SeasonProvider({
  initialPreference,
  children
}: {
  initialPreference: SeasonPreference;
  children: ReactNode;
}) {
  const [preference, set] = useState(initialPreference);
  const setPreference = useCallback((value: SeasonPreference) => {
    set(value);
    document.documentElement.dataset.season = resolveSeason(value, new Date());
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${seasonPreferenceCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }, []);

  useEffect(() => {
    if (preference === 'auto') {
      return watchSeason((season) => {
        document.documentElement.dataset.season = season;
      });
    }
    document.documentElement.dataset.season = preference;
  }, [preference]);

  return (
    <SeasonContext.Provider value={{ preference, setPreference }}>
      {children}
    </SeasonContext.Provider>
  );
}
