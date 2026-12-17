import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff } from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Modal } from '@monority/ui/modal';
import { Stack } from '@monority/ui/stack';
import { Text } from '@monority/ui/text';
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
        <Button
          variant="outline"
          size="sm"
          iconLeading={<Download className="h-3.5 w-3.5" />}
          onClick={() => void handleInstallClick()}
        >
          <span className="hidden sm:inline">Installer l’application</span>
        </Button>
      );
    }

    if (isIOS) {
      return (
        <>
          <Button
            variant="outline"
            size="sm"
            iconLeading={<Download className="h-3.5 w-3.5" />}
            onClick={() => setShowIOSGuide(true)}
          >
            <span className="hidden sm:inline">Installer sur iOS</span>
          </Button>
          <IOSInstallModal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} />
        </>
      );
    }

    return null;
  }

  return (
    <Card padding="lg" variant="default">
      <Card.Header
        title={
          <Stack direction="horizontal" align="center" gap="xs">
            <Smartphone className="h-4 w-4" />
            <span>Application installable & Mode hors ligne (PWA)</span>
          </Stack>
        }
        description="Installez monomory comme une application dédiée sur ordinateur ou mobile : l’interface et vos données locales fonctionnent sans connexion Internet."
        actions={
          isInstalled ? (
            <Stack direction="horizontal" align="center" gap="xs">
              <CheckCircle2 className="h-4 w-4" />
              <Text size="xs" tone="success">
                Installée en mode autonome
              </Text>
            </Stack>
          ) : isInstallable ? (
            <Button
              variant="primary"
              size="sm"
              iconLeading={<Download className="h-3.5 w-3.5" />}
              onClick={() => void handleInstallClick()}
            >
              Installer l’application
            </Button>
          ) : isIOS ? (
            <Button
              variant="outline"
              size="sm"
              iconLeading={<Share className="h-3.5 w-3.5" />}
              onClick={() => setShowIOSGuide(true)}
            >
              Guide d’installation iOS
            </Button>
          ) : (
            <Text size="xs" tone="muted">
              Disponible via l’icône d’installation du navigateur
            </Text>
          )
        }
      />
      <IOSInstallModal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} />
    </Card>
  );
}

function IOSInstallModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      onClose={onClose}
      title="Installer sur iPhone / iPad"
      footer={
        <Button variant="primary" size="sm" fullWidth onClick={onClose}>
          Compris
        </Button>
      }
    >
      <ol className="list-decimal space-y-2 pl-4 text-xs leading-relaxed">
        <li>
          Touchez le bouton <strong>Partager</strong> dans la barre d’outils Safari.
        </li>
        <li>
          Faites défiler vers le bas et touchez <strong>Sur l’écran d’accueil</strong>.
        </li>
        <li>
          Validez avec <strong>Ajouter</strong> pour ouvrir monomory en plein écran hors ligne.
        </li>
      </ol>
    </Modal>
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
    <div className="fixed right-4 bottom-18 left-4 z-40 sm:right-auto lg:bottom-4">
      <Callout
        tone="warning"
        size="sm"
        variant="surface"
        icon={<WifiOff className="h-3.5 w-3.5" />}
        description={`Mode hors ligne — mémoire locale active${hasPendingCloudSync ? ' · synchronisation Cloud programmée au retour du réseau' : ''}`}
      />
    </div>
  );
}
