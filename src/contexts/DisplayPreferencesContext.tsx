'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type UiScaleOption = 'compact' | 'normal' | 'large';
export type TableDensityOption = 'dense' | 'comfortable';

export interface DisplayPreferencesState {
  uiScale: UiScaleOption;
  tableDensity: TableDensityOption;
  sidebarCollapsed: boolean;
  fullWidth: boolean;
}

export interface DisplayPreferencesContextValue extends DisplayPreferencesState {
  mounted: boolean;
  isFullscreen: boolean;
  setUiScale: (scale: UiScaleOption) => void;
  setTableDensity: (density: TableDensityOption) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setFullWidth: (full: boolean) => void;
  toggleFullscreen: () => Promise<void>;
  resetPreferences: () => void;
}

export const DISPLAY_PREFS_STORAGE_KEY = 'nexway_display_preferences_v1';

const DEFAULT_PREFERENCES: DisplayPreferencesState = {
  uiScale: 'normal',
  tableDensity: 'comfortable',
  sidebarCollapsed: false,
  fullWidth: false,
};

/**
 * Escala basada exclusivamente en font-size raíz (rem), nunca zoom ni transform: scale(),
 * garantizando que popovers, tooltips y modales Radix conserven coordenadas exactas.
 */
const ROOT_FONT_SIZE_MAP: Record<UiScaleOption, string> = {
  compact: '13.6px', // 85% de 16px
  normal: '16px',    // 100% estándar
  large: '18.4px',   // 115% de 16px
};

const DisplayPreferencesContext = createContext<DisplayPreferencesContextValue>({
  ...DEFAULT_PREFERENCES,
  mounted: false,
  isFullscreen: false,
  setUiScale: () => {},
  setTableDensity: () => {},
  setSidebarCollapsed: () => {},
  toggleSidebarCollapsed: () => {},
  setFullWidth: () => {},
  toggleFullscreen: async () => {},
  resetPreferences: () => {},
});

function applyPreferencesToDom(prefs: DisplayPreferencesState) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.fontSize = ROOT_FONT_SIZE_MAP[prefs.uiScale] || '16px';
  root.setAttribute('data-ui-scale', prefs.uiScale);
  root.setAttribute('data-density', prefs.tableDensity);
  root.setAttribute('data-full-width', prefs.fullWidth ? 'true' : 'false');
}

function readStoredPreferences(): DisplayPreferencesState {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(DISPLAY_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const uiScale: UiScaleOption =
        parsed?.uiScale === 'compact' || parsed?.uiScale === 'normal' || parsed?.uiScale === 'large'
          ? parsed.uiScale
          : 'normal';
      const tableDensity: TableDensityOption =
        parsed?.tableDensity === 'dense' || parsed?.tableDensity === 'comfortable'
          ? parsed.tableDensity
          : 'comfortable';
      return {
        uiScale,
        tableDensity,
        sidebarCollapsed: Boolean(parsed?.sidebarCollapsed),
        fullWidth: Boolean(parsed?.fullWidth),
      };
    }

    // Compatibilidad hacia atrás con la clave previa nexway_ui_scale si existía
    const legacyScale = window.localStorage.getItem('nexway_ui_scale');
    if (legacyScale === 'compact') {
      return { ...DEFAULT_PREFERENCES, uiScale: 'compact' };
    }
    if (legacyScale === 'large' || legacyScale === 'comfortable') {
      return { ...DEFAULT_PREFERENCES, uiScale: 'large' };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PREFERENCES;
}

export function DisplayPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<DisplayPreferencesState>(DEFAULT_PREFERENCES);
  const [mounted, setMounted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const stored = readStoredPreferences();
    setPrefs(stored);
    applyPreferencesToDom(stored);
    setMounted(true);

    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, []);

  const persistAndApply = useCallback((updater: (prev: DisplayPreferencesState) => DisplayPreferencesState) => {
    setPrefs((prev) => {
      const next = updater(prev);
      applyPreferencesToDom(next);
      try {
        window.localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const setUiScale = useCallback(
    (uiScale: UiScaleOption) => persistAndApply((prev) => ({ ...prev, uiScale })),
    [persistAndApply]
  );

  const setTableDensity = useCallback(
    (tableDensity: TableDensityOption) => persistAndApply((prev) => ({ ...prev, tableDensity })),
    [persistAndApply]
  );

  const setSidebarCollapsed = useCallback(
    (sidebarCollapsed: boolean) => persistAndApply((prev) => ({ ...prev, sidebarCollapsed })),
    [persistAndApply]
  );

  const toggleSidebarCollapsed = useCallback(
    () => persistAndApply((prev) => ({ ...prev, sidebarCollapsed: !prev.sidebarCollapsed })),
    [persistAndApply]
  );

  const setFullWidth = useCallback(
    (fullWidth: boolean) => persistAndApply((prev) => ({ ...prev, fullWidth })),
    [persistAndApply]
  );

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore browser restrictions
    }
  }, []);

  const resetPreferences = useCallback(() => {
    setPrefs(DEFAULT_PREFERENCES);
    applyPreferencesToDom(DEFAULT_PREFERENCES);
    try {
      window.localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(DEFAULT_PREFERENCES));
      window.localStorage.removeItem('nexway_ui_scale');
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<DisplayPreferencesContextValue>(
    () => ({
      ...prefs,
      mounted,
      isFullscreen,
      setUiScale,
      setTableDensity,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      setFullWidth,
      toggleFullscreen,
      resetPreferences,
    }),
    [
      prefs,
      mounted,
      isFullscreen,
      setUiScale,
      setTableDensity,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      setFullWidth,
      toggleFullscreen,
      resetPreferences,
    ]
  );

  return (
    <DisplayPreferencesContext.Provider value={value}>
      {children}
    </DisplayPreferencesContext.Provider>
  );
}

export function useDisplayPreferences() {
  return useContext(DisplayPreferencesContext);
}
