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
    <section className="space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            {configured ? (
              <Cloud className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            ) : (
              <CloudOff className="h-4 w-4 text-zinc-400" />
            )}
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Synchronisation Cloud (PostgreSQL Neon)
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Optionnelle et local-first : retrouvez vos projets sur plusieurs appareils tout en conservant une copie complète hors ligne.
          </p>
        </div>

        {session && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Déconnexion
          </button>
        )}
      </div>

      {!isOnline && (
        <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>
            Vous êtes actuellement hors ligne. Toutes vos modifications sont enregistrées localement
            {session && hasPendingCloudSync
              ? ' et seront envoyées automatiquement vers Neon dès le retour du réseau.'
              : '.'}
          </span>
        </div>
      )}

      {configured === null ? (
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Vérification de la configuration Cloud…</span>
        </div>
      ) : !configured ? (
        <div className="rounded-md border border-dashed border-zinc-300 bg-zinc-50/70 p-4 text-xs leading-relaxed text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-300">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
            Base PostgreSQL Neon prête à être branchée
          </div>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">
            Votre espace fonctionne déjà à 100 % en local. Pour activer la sauvegarde et la synchronisation multi-appareils gratuite sur Neon :
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-zinc-600 dark:text-zinc-400">
            <li>Créez une base PostgreSQL gratuite sur <strong>neon.tech</strong> (1 Go gratuit, réveil automatique).</li>
            <li>Copiez la chaîne de connexion PostgreSQL dans <strong>Settings &gt; Secrets</strong> sous le nom <code className="font-mono text-zinc-900 dark:text-zinc-100">NEON_DATABASE_URL</code>.</li>
            <li>Les tables comptes, sessions, workspaces, appareils et journal de synchronisation seront créées automatiquement au premier login.</li>
          </ol>
        </div>
      ) : !session ? (
        <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <div className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`rounded-sm px-3 py-1 text-xs font-medium ${
                authMode === 'login'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`rounded-sm px-3 py-1 text-xs font-medium ${
                authMode === 'register'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Créer un compte
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {authMode === 'register' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Nom d’affichage (optionnel)
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ex. Alain"
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Adresse e-mail
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.fr"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Mot de passe (8 caractères min.)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              Appareil : <span className="font-medium text-zinc-700 dark:text-zinc-300">{deviceMeta.device_label}</span>
            </span>
            <button
              type="submit"
              disabled={busy || !isOnline}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {authMode === 'register' ? 'Créer mon compte Cloud' : 'Se connecter'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          {/* Account & Revision Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-zinc-600 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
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
                  <span>Dernière sync : {formatDateTime(remoteUpdatedAt)}</span>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void refreshCloudMeta(session.token)}
              className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 disabled:opacity-50 dark:hover:text-zinc-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>

          {/* Sync Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handlePush(false)}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
              {remoteRevision === 0 ? 'Initialiser mon espace dans le Cloud' : 'Envoyer vers le Cloud (Push)'}
            </button>
            <button
              type="button"
              disabled={busy || !isOnline || remoteRevision === 0}
              onClick={() => void handlePull()}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <CloudDownload className="h-3.5 w-3.5" />
              Récupérer depuis le Cloud (Pull)
            </button>
            {hasPendingCloudSync && (
              <span className="text-xs text-amber-700 dark:text-amber-400">
                Modifications locales en attente d’envoi
              </span>
            )}
          </div>

          {/* Explicit Conflict Resolution Banner (Zero silent overwrite) */}
          {conflict && (
            <div className="space-y-3 rounded-md border border-dashed border-amber-400 bg-amber-50/50 p-4 dark:border-amber-700 dark:bg-amber-950/20">
              <div className="flex items-start gap-2.5 text-xs">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <div className="font-semibold text-zinc-950 dark:text-zinc-50">
                    Conflit de synchronisation détecté (Cloud rév. {conflict.remote_revision})
                  </div>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                    {conflict.message} Dernière mise à jour distante : {formatDateTime(conflict.remote_updated_at)}.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResolveUseCloud}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Récupérer la version Cloud (rév. {conflict.remote_revision})
                </button>
                <button
                  type="button"
                  onClick={() => void handlePush(true)}
                  className="rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-300"
                >
                  Remplacer le Cloud par ma version locale
                </button>
              </div>
            </div>
          )}

          {/* Connected Devices & Recent Sync Log */}
          {(devices.length > 0 || recentSyncs.length > 0) && (
            <div className="grid gap-4 border-t border-zinc-100 pt-4 text-xs sm:grid-cols-2 dark:border-zinc-800">
              <div>
                <div className="font-medium text-zinc-600 dark:text-zinc-400">
                  Appareils synchronisés ({devices.length})
                </div>
                <ul className="mt-2 space-y-1.5">
                  {devices.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 text-zinc-700 dark:text-zinc-300">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Laptop className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        <span className="truncate">
                          {d.label}
                          {d.id === deviceMeta.device_id ? ' (cet appareil)' : ''}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-zinc-500">
                        rév. {d.last_sync_revision}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="font-medium text-zinc-600 dark:text-zinc-400">
                  Journal de synchronisation
                </div>
                <ul className="mt-2 space-y-1.5">
                  {recentSyncs.slice(0, 5).map((op) => (
                    <li key={op.seq} className="flex items-baseline justify-between gap-2 text-zinc-700 dark:text-zinc-300">
                      <span className="truncate">
                        <span className="font-mono text-zinc-500">#{op.seq}</span> · {op.summary}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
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
    </section>
  );
}
