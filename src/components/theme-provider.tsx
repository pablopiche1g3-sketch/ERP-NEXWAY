"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

export type UiStyle = 'empresarial' | 'moderno';

export const UI_STYLE_STORAGE_KEY = 'nexway_ui_style';

interface UiStyleContextValue {
  uiStyle: UiStyle;
  setUiStyle: (style: UiStyle) => void;
}

const UiStyleContext = React.createContext<UiStyleContextValue>({
  uiStyle: 'empresarial',
  setUiStyle: () => {},
});

export function useUiStyle() {
  return React.useContext(UiStyleContext);
}

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  const [uiStyle, setUiStyleState] = React.useState<UiStyle>('empresarial');

  React.useEffect(() => {
    let effectiveStyle: UiStyle = 'empresarial';
    try {
      const saved = window.localStorage.getItem(UI_STYLE_STORAGE_KEY);
      if (saved === 'moderno' || saved === 'empresarial') {
        effectiveStyle = saved;
      }
    } catch {}
    setUiStyleState(effectiveStyle);
    document.documentElement.setAttribute('data-ui-style', effectiveStyle);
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

  return (
    <NextThemesProvider {...props}>
      <UiStyleContext.Provider value={{ uiStyle, setUiStyle }}>
        {children}
      </UiStyleContext.Provider>
    </NextThemesProvider>
  )
}