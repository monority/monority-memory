import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Laptop,
  Loader2,
  LogOut,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { Input } from '@monority/ui/input';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';
import type { MemoryDatabase } from '../domain/types';
import type {
  CloudDevice,
  CloudSession,
  CloudSyncLogEntry,
  DeviceMeta,
} from '../services/syncClient';
import {
  fetchCloudMe,
  getCloudStatus,
  loadDeviceMeta,
  loginCloudAccount,
  logoutCloudAccount,
  pullWorkspaceFromCloud,
  pushWorkspaceToCloud,
  registerCloudAccount,
  saveDeviceMeta,
} from '../services/syncClient';
import { formatDateTime } from './StatusText';

export function CloudSyncPanel({
  db,
  session,
  isOnline,
  hasPendingCloudSync,
  onSyncSettled,
  onSessionChange,
  onReplaceDatabase,
  onNotify,
}: {
  db: MemoryDatabase;
  session: CloudSession | null;
  isOnline: boolean;
  hasPendingCloudSync: boolean;
  onSyncSettled: () => void;
  onSessionChange: (next: CloudSession | null) => void;
  onReplaceDatabase: (next: MemoryDatabase) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);

  const [deviceMeta, setDeviceMeta] = useState<DeviceMeta>(() => loadDeviceMeta());
  const [remoteRevision, setRemoteRevision] = useState<number | null>(null);
  const [remoteUpdatedAt, setRemoteUpdatedAt] = useState<string | null>(null);
  const [devices, setDevices] = useState<CloudDevice[]>([]);
  const [recentSyncs, setRecentSyncs] = useState<CloudSyncLogEntry[]>([]);

  const [conflict, setConflict] = useState<{
    message: string;
    remote_revision: number;
    remote_updated_at: string;
    remote_device_id: string | null;
    remote_state: MemoryDatabase;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void getCloudStatus().then((res) => {
      if (active) setConfigured(res.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshCloudMeta = async (token: string) => {
    try {
      const me = await fetchCloudMe(token);
      setRemoteRevision(me.workspace_meta?.workspace_revision ?? 0);
      setRemoteUpdatedAt(me.workspace_meta?.updated_at ?? null);
      setDevices(me.devices);
      setRecentSyncs(me.recent_syncs);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Impossible de consulter le Cloud.', 'error');
    }
  };

  useEffect(() => {
    if (session?.token && isOnline) {
      void refreshCloudMeta(session.token);
    } else if (!session?.token) {
      setRemoteRevision(null);
      setRemoteUpdatedAt(null);
      setDevices([]);
      setRecentSyncs([]);
      setConflict(null);
    }
  }, [session?.token, isOnline]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const nextSession =
        authMode === 'register'
          ? await registerCloudAccount({
              email,
              password,
              display_name: displayName.trim() || undefined,
              device_id: deviceMeta.device_id,
              device_label: deviceMeta.device_label,
            })
          : await loginCloudAccount({
              email,
              password,
              device_id: deviceMeta.device_id,
              device_label: deviceMeta.device_label,
            });
      onSessionChange(nextSession);
      setPassword('');
      onNotify(
        authMode === 'register'
          ? `Compte créé (${nextSession.user.email}). Vous pouvez synchroniser votre espace.`
          : `Connecté en tant que ${nextSession.user.email}.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur d’authentification.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (!session) return;
    setBusy(true);
    try {
      await logoutCloudAccount(session.token);
    } catch {
      // Clear local session regardless
    } finally {
      onSessionChange(null);
      setBusy(false);
      onNotify('Déconnecté. Vos données locales restent intégralement conservées.');
    }
  };

  const handlePush = async (force = false) => {
    if (!session) return;
    setBusy(true);
    setConflict(null);
    try {
      const res = await pushWorkspaceToCloud({
        token: session.token,
        device_id: deviceMeta.device_id,
        device_label: deviceMeta.device_label,
        expected_revision: deviceMeta.last_synced_revision,
        state: db,
        summary: `${db.projects.length} projet(s), ${db.decisions.length} décision(s), ${db.sources.length} source(s)`,
        force,
      });

      if (res.status === 'conflict') {
        setConflict({
          message: res.message,
          remote_revision: res.remote_revision,
          remote_updated_at: res.remote_updated_at,
          remote_device_id: res.remote_device_id,
          remote_state: res.remote_state,
        });
        setRemoteRevision(res.remote_revision);
        onNotify('Conflit détecté avec une version Cloud plus récente.', 'error');
        return;
      }

      const updatedMeta: DeviceMeta = {
        ...deviceMeta,
        last_synced_revision: res.workspace_revision,
        last_synced_at: res.synced_at,
      };
      saveDeviceMeta(updatedMeta);
      setDeviceMeta(updatedMeta);
      setRemoteRevision(res.workspace_revision);
      setRemoteUpdatedAt(res.synced_at);
      setDevices(res.devices);
      setRecentSyncs(res.recent_syncs);
      onSyncSettled();
      onNotify(
        res.action === 'bootstrap'
          ? `Espace local initialisé sur Neon PostgreSQL (rév. ${res.workspace_revision}).`
          : `Synchronisation envoyée vers Neon PostgreSQL (rév. ${res.workspace_revision}).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la synchronisation.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    if (!session) return;
    setBusy(true);
    setConflict(null);
    try {
      const res = await pullWorkspaceFromCloud(session.token);
      if (!res.exists || !res.state) {
        onNotify('Aucune donnée distante pour ce compte. Cliquez sur « Envoyer vers le Cloud » pour initialiser.');
        return;
      }
      onReplaceDatabase(res.state);
      const updatedMeta: DeviceMeta = {
        ...deviceMeta,
        last_synced_revision: res.workspace_revision,
        last_synced_at: res.updated_at ?? new Date().toISOString(),
      };
      saveDeviceMeta(updatedMeta);
      setDeviceMeta(updatedMeta);
      setRemoteRevision(res.workspace_revision);
      setRemoteUpdatedAt(res.updated_at ?? null);
      setDevices(res.devices);
      setRecentSyncs(res.recent_syncs);
      onSyncSettled();
      onNotify(`Espace synchronisé depuis le Cloud (rév. ${res.workspace_revision}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Échec de la récupération Cloud.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveUseCloud = () => {
    if (!conflict) return;
    onReplaceDatabase(conflict.remote_state);
    const updatedMeta: DeviceMeta = {
      ...deviceMeta,
      last_synced_revision: conflict.remote_revision,
      last_synced_at: conflict.remote_updated_at,
    };
    saveDeviceMeta(updatedMeta);
    setDeviceMeta(updatedMeta);
    setConflict(null);
    onSyncSettled();
    onNotify(`Version Cloud appliquée (rév. ${conflict.remote_revision}).`);
  };

  return (
    <Card padding="md" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {configured ? (
              <Cloud className="h-4 w-4 text-[var(--mr-accent-text)]" />
            ) : (
              <CloudOff className="h-4 w-4 text-[var(--mr-text-tertiary)]" />
            )}
            <Title as="h2" size="sm">
              Synchronisation Cloud (PostgreSQL Neon)
            </Title>
          </div>
          <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
            Optionnelle et locale d’abord : retrouvez vos projets sur plusieurs appareils tout en conservant une copie complète hors ligne.
          </Text>
        </div>

        {session && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleLogout()}
            iconLeading={<LogOut className="h-3.5 w-3.5" />}
          >
            Déconnexion
          </Button>
        )}
      </div>

      {!isOnline && (
        <Callout
          tone="warning"
          size="sm"
          icon={<WifiOff className="h-4 w-4" />}
          description={`Vous êtes actuellement hors ligne. Toutes vos modifications sont enregistrées localement${
            session && hasPendingCloudSync
              ? ' et seront envoyées automatiquement vers Neon dès le retour du réseau.'
              : '.'
          }`}
        />
      )}

      {configured === null ? (
        <div className="flex items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Vérification de la configuration Cloud…</span>
        </div>
      ) : !configured ? (
        <Card padding="sm" variant="sunken" className="border-dashed text-xs leading-relaxed">
          <Text as="div" size="xs" className="font-semibold">
            Base PostgreSQL Neon prête à être branchée
          </Text>
          <Text as="p" size="xs" tone="muted" className="mt-1">
            Votre espace fonctionne déjà à 100 % en local. Pour activer la sauvegarde et la synchronisation multi-appareils gratuite sur Neon :
          </Text>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-[var(--mr-text-secondary)]">
            <li>Créez une base PostgreSQL gratuite sur <Text.Strong>neon.tech</Text.Strong> (1 Go gratuit, réveil automatique).</li>
            <li>Copiez la chaîne de connexion PostgreSQL dans <Text.Strong>Paramètres &gt; Secrets</Text.Strong> sous le nom <Code>NEON_DATABASE_URL</Code>.</li>
            <li>Les tables comptes, sessions, espaces, appareils et journal de synchronisation seront créées automatiquement à la première connexion.</li>
          </ol>
        </Card>
      ) : !session ? (
        <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4 pt-4 border-t border-[var(--mr-border-subtle)]">
          <SegmentedControl
            size="sm"
            value={authMode}
            onChange={(v) => setAuthMode(v as 'login' | 'register')}
            options={[
              { value: 'login', label: 'Se connecter' },
              { value: 'register', label: 'Créer un compte' },
            ]}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            {authMode === 'register' && (
              <div className="sm:col-span-2">
                <Input
                  label="Nom d’affichage (optionnel)"
                  size="sm"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ex. Alain"
                />
              </div>
            )}
            <Input
              label="Adresse e-mail"
              size="sm"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vous@exemple.fr"
            />
            <Input
              label="Mot de passe (8 caractères min.)"
              size="sm"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Text size="xs" tone="muted">
              Appareil : <Text.Strong>{deviceMeta.device_label}</Text.Strong>
            </Text>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={busy || !isOnline}
              iconLeading={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}
            >
              {authMode === 'register' ? 'Créer mon compte Cloud' : 'Se connecter'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4 pt-4 border-t border-[var(--mr-border-subtle)]">
          {/* Account & Revision Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-[var(--mr-text-secondary)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--mr-success-text)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {session.user.email}
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                Local : rév. {deviceMeta.last_synced_revision}
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                Cloud : rév. {remoteRevision ?? '…'}
              </span>
              {remoteUpdatedAt && (
                <>
                  <span>·</span>
                  <span>Dernière synchronisation : {formatDateTime(remoteUpdatedAt)}</span>
                </>
              )}
            </div>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy || !isOnline}
              onClick={() => void refreshCloudMeta(session.token)}
              iconLeading={<RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />}
            >
              Actualiser
            </Button>
          </div>

          {/* Sync Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={busy || !isOnline}
              onClick={() => void handlePush(false)}
              iconLeading={
                busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5" />
                )
              }
            >
              {remoteRevision === 0 ? 'Initialiser mon espace dans le Cloud' : 'Envoyer vers le Cloud'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !isOnline || remoteRevision === 0}
              onClick={() => void handlePull()}
              iconLeading={<CloudDownload className="h-3.5 w-3.5" />}
            >
              Récupérer depuis le Cloud
            </Button>
            {hasPendingCloudSync && (
              <Text size="xs" tone="warning">
                Modifications locales en attente d’envoi
              </Text>
            )}
          </div>

          {/* Explicit Conflict Resolution Banner */}
          {conflict && (
            <Callout
              tone="warning"
              size="sm"
              icon={<AlertTriangle className="h-4 w-4" />}
              title={`Conflit de synchronisation détecté (Cloud rév. ${conflict.remote_revision})`}
              description={`${conflict.message} Dernière mise à jour distante : ${formatDateTime(conflict.remote_updated_at)}.`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    tone="success"
                    onClick={handleResolveUseCloud}
                  >
                    Récupérer la version Cloud (rév. {conflict.remote_revision})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handlePush(true)}
                  >
                    Remplacer le Cloud par ma version locale
                  </Button>
                </div>
              }
            />
          )}

          {/* Connected Devices & Recent Sync Log */}
          {(devices.length > 0 || recentSyncs.length > 0) && (
            <div className="grid gap-4 pt-4 text-xs sm:grid-cols-2 border-t border-[var(--mr-border-subtle)]">
              <div>
                <Text as="div" size="xs" tone="muted" className="font-medium">
                  Appareils synchronisés ({devices.length})
                </Text>
                <ul className="mt-2 space-y-1.5">
                  {devices.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 text-[var(--mr-text-primary)]">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Laptop className="h-3.5 w-3.5 shrink-0 text-[var(--mr-text-tertiary)]" />
                        <span className="truncate">
                          {d.label}
                          {d.id === deviceMeta.device_id ? ' (cet appareil)' : ''}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-[var(--mr-text-secondary)]">
                        rév. {d.last_sync_revision}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <Text as="div" size="xs" tone="muted" className="font-medium">
                  Journal de synchronisation
                </Text>
                <ul className="mt-2 space-y-1.5">
                  {recentSyncs.slice(0, 5).map((op) => (
                    <li key={op.seq} className="flex items-baseline justify-between gap-2 text-[var(--mr-text-primary)]">
                      <span className="truncate">
                        <span className="font-mono text-[var(--mr-text-secondary)]">#{op.seq}</span> · {op.summary}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--mr-text-tertiary)]">
                        {formatDateTime(op.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
