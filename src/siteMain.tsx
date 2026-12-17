import React, { useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@monority/ui';
import '@monority/ui/styles.css';
import '@monority/ui/fonts/jakarta.css';
import '@monority/ui/fonts/mono.css';
import { LandingView } from './components/LandingView';
import { createSeedDatabase } from './domain/seed';

function SiteVitrineApp() {
  const previewDb = useMemo(() => createSeedDatabase(), []);

  const handleOpenPreview = (target?: 'project' | 'pipeline') => {
    const dest = target === 'pipeline' ? '/app?section=pipeline' : '/app';
    window.location.assign(dest);
  };

  return (
    <ThemeProvider
      defaultFont="jakarta"
      defaultDepth="architectural"
      defaultRadius="default"
      defaultDensity="default"
    >
      <LandingView db={previewDb} onOpenPreview={handleOpenPreview} />
    </ThemeProvider>
  );
}

createRoot(document.getElementById('root')!).render(<SiteVitrineApp />);
