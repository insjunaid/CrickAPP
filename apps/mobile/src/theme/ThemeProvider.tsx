import { createContext, useContext, useState, type PropsWithChildren } from 'react';
import { themes, type ThemeName } from 'ui';

type ThemeContextValue = {
  name: ThemeName;
  theme: (typeof themes)[ThemeName];
  setTheme: (name: ThemeName) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const [name, setTheme] = useState<ThemeName>('dark');
  return (
    <ThemeContext.Provider value={{ name, theme: themes[name], setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme requires ThemeProvider');
  return value;
}
