import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LandingView } from './components/LandingView';
import { createSeedDatabase } from './domain/seed';
import './index.css';

const SITE_THEME_KEY = 'monomory_site_theme';

function SiteVitrineApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem(SITE_THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'light';
  });

  const previewDb = useMemo(() => createSeedDatabase(), []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleToggleTheme = (next: 'light' | 'dark') => {
    setTheme(next);
    try {
      window.localStorage.setItem(SITE_THEME_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleOpenPreview = (target?: 'project' | 'pipeline') => {
    const dest = target === 'pipeline' ? '/app?section=pipeline' : '/app';
    window.location.assign(dest);
  };

  return (
    <LandingView
      db={previewDb}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onOpenPreview={handleOpenPreview}
    />
  );
}

createRoot(document.getElementById('root')!).render(<SiteVitrineApp />);
