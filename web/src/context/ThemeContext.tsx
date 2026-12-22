import React, { createContext, useContext, useEffect, useState } from 'react';

type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
  toggleTheme: () => {},
});

function getInitialTheme(): { mode: ThemeMode; manual: boolean } {
  try {
    const saved = localStorage.getItem('drendor_theme');
    if (saved === 'dark' || saved === 'light') {
      return { mode: saved, manual: true };
    }
  } catch {
    // ignore storage errors
  }
  // Keeper-style pure #000000 OLED dark by default
  return { mode: 'dark', manual: false };
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = getInitialTheme();
  const [theme, setThemeState] = useState<ThemeMode>(initial.mode);
  const [isManual, setIsManual] = useState<boolean>(initial.manual);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
    if (isManual) {
      try {
        localStorage.setItem('drendor_theme', theme);
      } catch {
        // ignore storage errors
      }
    }
  }, [theme, isManual]);

  const setTheme = (mode: ThemeMode) => {
    setIsManual(true);
    setThemeState(mode);
  };

  const toggleTheme = () => {
    setIsManual(true);
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
