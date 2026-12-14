"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

export type UiStyle = 'empresarial' | 'moderno';
export type UiScale = 'compact' | 'normal' | 'comfortable' | 'large';

export const UI_STYLE_STORAGE_KEY = 'nexway_ui_style';
export const UI_SCALE_STORAGE_KEY = 'nexway_ui_scale';

const UI_SCALE_FONT_PX: Record<UiScale, string> = {
  compact: '14.4px',
  normal: '16px',
  comfortable: '17.6px',
  large: '19.2px',
};

interface UiStyleContextValue {
  uiStyle: UiStyle;
  setUiStyle: (style: UiStyle) => void;
  uiScale: UiScale;
  setUiScale: (scale: UiScale) => void;
}

const UiStyleContext = React.createContext<UiStyleContextValue>({
  uiStyle: 'empresarial',
  setUiStyle: () => {},
  uiScale: 'normal',
  setUiScale: () => {},
});

export function useUiStyle() {
  return React.useContext(UiStyleContext);
}

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  const [uiStyle, setUiStyleState] = React.useState<UiStyle>('empresarial');
  const [uiScale, setUiScaleState] = React.useState<UiScale>('normal');

  React.useEffect(() => {
    let effectiveStyle: UiStyle = 'empresarial';
    let effectiveScale: UiScale = 'normal';
    try {
      const saved = window.localStorage.getItem(UI_STYLE_STORAGE_KEY);
      if (saved === 'moderno' || saved === 'empresarial') {
        effectiveStyle = saved;
      }
      const savedScale = window.localStorage.getItem(UI_SCALE_STORAGE_KEY);
      if (
        savedScale === 'compact' ||
        savedScale === 'normal' ||
        savedScale === 'comfortable' ||
        savedScale === 'large'
      ) {
        effectiveScale = savedScale;
      }
    } catch {}
    setUiStyleState(effectiveStyle);
    setUiScaleState(effectiveScale);
    document.documentElement.setAttribute('data-ui-style', effectiveStyle);
    document.documentElement.setAttribute('data-ui-scale', effectiveScale);
    document.documentElement.style.fontSize = UI_SCALE_FONT_PX[effectiveScale];
  }, []);

  const setUiStyle = React.useCallback((next: UiStyle) => {
    setUiStyleState(next);
    try {
      window.localStorage.setItem(UI_STYLE_STORAGE_KEY, next);
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-ui-style', next);
    }
  }, []);

  const setUiScale = React.useCallback((next: UiScale) => {
    setUiScaleState(next);
    try {
      window.localStorage.setItem(UI_SCALE_STORAGE_KEY, next);
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-ui-scale', next);
      document.documentElement.style.fontSize = UI_SCALE_FONT_PX[next];
    }
  }, []);

  return (
    <NextThemesProvider {...props}>
      <UiStyleContext.Provider value={{ uiStyle, setUiStyle, uiScale, setUiScale }}>
        {children}
      </UiStyleContext.Provider>
    </NextThemesProvider>
  )
}