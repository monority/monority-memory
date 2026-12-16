import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';

export function PWAInstallButton({
  variant = 'header',
  onInstalled,
}: {
  variant?: 'header' | 'settings';
  onInstalled?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const handleInstallClick = async () => {
    const accepted = await install();
    if (accepted && onInstalled) {
      onInstalled();
    }
  };

  if (variant === 'header') {
    if (isInstalled) return null;

    if (isInstallable) {
      return (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100/80 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Installer l’app</span>
        </button>
      );
    }

    if (isIOS) {
      return (
        <>
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Installer sur iOS</span>
          </button>
          {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
        </>
      );
    }

    return null;
  }

  // Settings card variant: always informative and clear
  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Application installable & Mode hors ligne (PWA)
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Installez Monority Project Memory comme une application dédiée sur ordinateur ou mobile : l’interface et vos données locales fonctionnent sans connexion Internet.
          </p>
        </div>

        {isInstalled ? (
          <div className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>Installée en mode autonome</span>
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Installer l’application
          </button>
        ) : isIOS ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Share className="h-3.5 w-3.5" />
            Guide d’installation iOS
          </button>
        ) : (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Disponible via l’icône d’installation de votre navigateur
          </span>
        )}
      </div>

      {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
    </section>
  );
}

function IOSInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Installer sur iPhone / iPad
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          <li>
            Touchez le bouton <strong>Partager</strong> dans la barre d’outils Safari.
          </li>
          <li>
            Faites défiler vers le bas et touchez <strong>Sur l’écran d’accueil</strong>.
          </li>
          <li>
            Validez avec <strong>Ajouter</strong> pour ouvrir Monority en plein écran hors ligne.
          </li>
        </ol>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-md bg-zinc-900 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          Compris
        </button>
      </div>
    </div>
  );
}

export function OfflineIndicator({
  isOnline,
  hasPendingCloudSync,
}: {
  isOnline: boolean;
  hasPendingCloudSync: boolean;
}) {
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed right-4 bottom-18 left-4 z-40 flex items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 shadow-md sm:right-auto lg:bottom-4 dark:border-amber-700/80 dark:bg-amber-950 dark:text-amber-100"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
      <span>
        Mode hors ligne — mémoire locale active
        {hasPendingCloudSync ? ' · sync Cloud programmée au retour du réseau' : ''}
      </span>
    </div>
  );
}

