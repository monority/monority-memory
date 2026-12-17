import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@monority/ui';
import '@monority/ui/styles.css';
import '@monority/ui/fonts/jakarta.css';
import '@monority/ui/fonts/mono.css';
import { LandingView, type SiteLocale } from './components/LandingView';
import { createSeedDatabase } from './domain/seed';

const SITE_LOCALE_KEY = 'monomory_site_locale';

function readInitialLocale(): SiteLocale {
  try {
    const saved = window.localStorage.getItem(SITE_LOCALE_KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'fr';
}

function SiteVitrineApp() {
  const previewDb = useMemo(() => createSeedDatabase(), []);
  const [locale, setLocale] = useState<SiteLocale>(readInitialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem(SITE_LOCALE_KEY, locale);
    } catch {
      // Ignore storage quota errors
    }
  }, [locale]);

  const handleOpenPreview = (target?: 'project' | 'pipeline') => {
    const dest = target === 'pipeline' ? '/app?section=pipeline' : '/app';
    window.location.assign(dest);
  };

  return (
    <ThemeProvider
      defaultFont="jakarta"
      defaultDepth="flat"
      defaultBorder="subtle"
      defaultRadius="compact"
      defaultDensity="default"
    >
      <LandingView
        db={previewDb}
        locale={locale}
        onChangeLocale={setLocale}
        onOpenPreview={handleOpenPreview}
      />
    </ThemeProvider>
  );
}

createRoot(document.getElementById('root')!).render(<SiteVitrineApp />);
