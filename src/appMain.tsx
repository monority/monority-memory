import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ThemeProvider } from '@monority/ui/theme-provider';
import { useTheme } from '@monority/ui/hooks';
import App from './App.tsx';
import './index.css';

// Register PWA service worker only in production; in dev, clear any stale SW
// so cached pre-bundled chunks can never cause duplicate React instances.
if (import.meta.env.PROD) {
  registerSW({ immediate: true });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((reg) => void reg.unregister());
  });
}

function ThemeBridge({ children }: { children: React.ReactNode }) {
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    if (resolvedTheme !== 'light' && resolvedTheme !== 'oled') {
      setTheme(resolvedTheme === 'sand' || resolvedTheme === 'high-contrast' ? 'light' : 'oled');
      return;
    }
    document.documentElement.classList.toggle('dark', resolvedTheme === 'oled');
    document.documentElement.style.colorScheme = resolvedTheme === 'oled' ? 'dark' : 'light';
  }, [resolvedTheme, setTheme]);

  return <>{children}</>;
}

createRoot(document.getElementById('root')!).render(
  <ThemeProvider
    defaultFont="jakarta"
    defaultDepth="flat"
    defaultBorder="subtle"
    defaultRadius="compact"
    defaultDensity="default"
  >
    <ThemeBridge>
      <App />
    </ThemeBridge>
  </ThemeProvider>,
);
