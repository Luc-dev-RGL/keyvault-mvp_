import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { useProject } from '@/components/layout/ProjectLayout';
import { useToast } from '@/context/toast-context';
import { useNow, useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { errorMessage, formatCountdown, formatDate, initials, projectCan } from '@/lib/format';
import type { AccessRequest, Environment, Grant, GrantScope, ProjectMember, ProjectRole, Secret, SecretPermission } from '@/lib/types';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Checkbox, FormField, SearchInput, Select, Textarea } from '@/components/ui/form';
import { ConfirmDialog, Drawer, Modal } from '@/components/ui/overlay';
import { EmptyState, ErrorState, LoadingState, Table, TableWrap } from '@/components/ui/states';

interface AccessData { requests: AccessRequest[]; grants: Grant[] }
type AccessMode = 'grant' | 'request';

function requestStatus(status: string) {
  return status === 'PENDING' ? 'En attente' : status === 'APPROVED' ? 'Approuvée' : status === 'REJECTED' ? 'Refusée' : status === 'CANCELLED' ? 'Annulée' : 'Expirée';
}
function requestVariant(status: string) {
  return status === 'PENDING' ? 'warning' : status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'danger' : 'default';
}
function scopeLabel(scope: GrantScope, count: number) {
  return scope === 'ENVIRONMENT' ? 'Environnement complet' : `${count} secret(s) sélectionné(s)`;
}
function toggleItem<T>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((current) => current !== item) : [...items, item];
}
function toggleSecretPermission(permissions: SecretPermission[], permission: SecretPermission): SecretPermission[] {
  if (permission === 'EXPORT') {
    if (permissions.includes('EXPORT')) return permissions.filter((current) => current !== 'EXPORT');
    return permissions.includes('READ') ? [...permissions, 'EXPORT'] : ['READ', 'EXPORT'];
  }
  if (permissions.includes('EXPORT')) return permissions;
  return toggleItem(permissions, permission);
}

function SecretPicker({
  projectId,
  environment,
  selected,
  onChange,
}: {
  projectId: string;
  environment: Environment;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const loader = useCallback(
    () => apiRequest<{ secrets: Secret[] }>(`/projects/${projectId}/environments/${environment.id}/secrets`),
    [projectId, environment.id],
  );
  const { data, loading, error, refresh } = useResource<{ secrets: Secret[] }>(loader);
  useEffect(() => { void refresh(); }, [environment.id, refresh]);

  return (
    <div className="rounded-lg border border-[var(--stroke)]">
      <div className="border-b border-[var(--divider)] bg-[var(--surface-2)] px-3 py-2 text-[11px] font-semibold">Périmètre des secrets <span className="ml-1 text-[var(--text-3)]">({selected.length} sélectionné(s))</span></div>
      {loading && !data ? <LoadingState label="Chargement des variables…" /> : error ? <ErrorState message={error} onRetry={() => void refresh()} /> : !data?.secrets.length ? <p className="p-3 text-xs text-[var(--text-2)]">Aucune variable dans cet environnement.</p> : (
        <div className="max-h-48 overflow-y-auto p-2">
          {data.secrets.map((secret) => (
            <label key={secret.id} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 hover:bg-[var(--brand-tint)]">
              <input type="checkbox" className="h-3.5 w-3.5 accent-[#0078d4]" checked={selected.includes(secret.id)} onChange={() => onChange(toggleItem(selected, secret.id))} />
              <span className="key-value min-w-0 flex-1 truncate text-xs">{secret.key}</span>
              <Badge variant={secret.classification === 'CONFIDENTIAL' ? 'warning' : 'default'}>{secret.classification === 'CONFIDENTIAL' ? 'Confidentiel' : 'Interne'}</Badge>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function AccessFormDrawer({
  open,
  onClose,
  mode,
  projectId,
  environments,
  members,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  mode: AccessMode;
  projectId: string;
  environments: Environment[];
  members: ProjectMember[];
  onSaved: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [environmentId, setEnvironmentId] = useState(environments[0]?.id ?? '');
  const [userId, setUserId] = useState('');
  const [scopeType, setScopeType] = useState<GrantScope>('ENVIRONMENT');
  const [secretIds, setSecretIds] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<SecretPermission[]>(['READ']);
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState('4');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const environment = environments.find((item) => item.id === environmentId) ?? environments[0];
  const maxDuration = environment?.maxAccessDuration ?? 24;

  useEffect(() => {
    if (!open) return;
    setEnvironmentId(environments[0]?.id ?? '');
    setUserId(''); setScopeType('ENVIRONMENT'); setSecretIds([]); setPermissions(['READ']); setReason('');
    setDuration(String(Math.min(4, environments[0]?.maxAccessDuration ?? 24))); setError(null);
  }, [open, environments]);

  function changeEnvironment(id: string) {
    setEnvironmentId(id); setSecretIds([]);
    const next = environments.find((item) => item.id === id);
    setDuration(String(Math.min(Number(duration) || 1, next?.maxAccessDuration ?? 24)));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!environment || permissions.length === 0 || (scopeType === 'SELECTED_SECRETS' && secretIds.length === 0)) return;
    setBusy(true); setError(null);
    try {
      const body = {
        ...(mode === 'grant' ? { userId } : {}),
        scopeType,
        secretIds,
        permissions,
        reason: reason.trim(),
        durationHours: Number(duration),
      };
      await apiRequest(`/environments/${environment.id}/${mode === 'grant' ? 'grants' : 'access-requests'}`, { method: 'POST', body });
      toast(mode === 'grant' ? 'Accès temporaire accordé.' : 'Demande d’accès envoyée.');
      onClose(); await onSaved();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={mode === 'grant' ? 'Partager un accès temporaire' : 'Demander un accès temporaire'}
      description={mode === 'grant' ? 'Accordez des droits limités dans le temps à un membre de l’organisation.' : 'Précisez le périmètre, les droits et la durée nécessaires.'}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Annuler</Button><Button type="submit" form="access-form" disabled={busy || !environment || !reason.trim() || permissions.length === 0 || (mode === 'grant' && !userId) || (scopeType === 'SELECTED_SECRETS' && secretIds.length === 0)}>{busy ? 'Envoi…' : mode === 'grant' ? 'Accorder l’accès' : 'Envoyer la demande'}</Button></>}
    >
      <form id="access-form" onSubmit={submit} className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="Environnement" htmlFor="access-env" required><Select id="access-env" data-autofocus value={environmentId} onChange={(event) => changeEnvironment(event.target.value)} required>{environments.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.maxAccessDuration} h max{item.requiresApproval ? ' · approbation requise' : ''}</option>)}</Select></FormField>
        {mode === 'grant' && <FormField label="Bénéficiaire" htmlFor="access-user" required hint="Seuls les développeurs et lecteurs actifs de ce projet sont proposés."><Select id="access-user" value={userId} onChange={(event) => setUserId(event.target.value)} required><option value="">Sélectionner un membre…</option>{members.filter((member) => member.status === 'ACTIVE' && (member.role === 'DEVELOPER' || member.role === 'READER')).map((member) => <option key={member.userId} value={member.userId}>{member.name} — {member.email}</option>)}</Select></FormField>}
        <FormField label="Périmètre" htmlFor="access-scope" required><Select id="access-scope" value={scopeType} onChange={(event) => { setScopeType(event.target.value as GrantScope); setSecretIds([]); }}><option value="ENVIRONMENT">Tous les secrets de l’environnement</option><option value="SELECTED_SECRETS">Secrets sélectionnés uniquement</option></Select></FormField>
        {scopeType === 'SELECTED_SECRETS' && environment && <SecretPicker projectId={projectId} environment={environment} selected={secretIds} onChange={setSecretIds} />}
        <fieldset><legend className="mb-2 text-xs font-semibold text-[var(--text-2)]">Permissions *</legend><div className="grid grid-cols-2 gap-2"><Checkbox label="Lire les valeurs" checked={permissions.includes('READ')} disabled={permissions.includes('EXPORT')} onChange={() => setPermissions((current) => toggleSecretPermission(current, 'READ'))} /><Checkbox label="Exporter" checked={permissions.includes('EXPORT')} onChange={() => setPermissions((current) => toggleSecretPermission(current, 'EXPORT'))} /></div></fieldset>
        <FormField label="Raison" htmlFor="access-reason" required hint="Expliquez le besoin opérationnel de cet accès."><Textarea id="access-reason" required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ex. Débogage de l’incident #123" /></FormField>
        <FormField label="Durée (heures)" htmlFor="access-duration" required hint={`Maximum autorisé pour cet environnement : ${maxDuration} h.`}><Input id="access-duration" type="number" required min={1} max={maxDuration} step={1} value={duration} onChange={(event) => setDuration(event.target.value)} /></FormField>
        <Alert variant="info">L’accès expire automatiquement et peut être révoqué avant son échéance. Le backend reste l’autorité finale.</Alert>
      </form>
    </Drawer>
  );
}

function DecisionModal({
  request,
  projectId,
  onClose,
  onDecided,
}: {
  request: AccessRequest | null;
  projectId: string;
  onClose: () => void;
  onDecided: () => Promise<void>;
}) {
  const { detail } = useProject();
  const { toast } = useToast();
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [duration, setDuration] = useState('1');
  const [comment, setComment] = useState('');
  const [permissions, setPermissions] = useState<SecretPermission[]>(['READ']);
  const [secretIds, setSecretIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const environment = request ? detail.project.environments.find((item) => item.id === request.environmentId) : undefined;
  const maxDuration = Math.min(request?.requestedDuration ?? 1, environment?.maxAccessDuration ?? 24);

  useEffect(() => {
    if (!request) return;
    setDecision('APPROVED'); setDuration(String(maxDuration)); setComment('');
    setPermissions(request.permissions); setSecretIds(request.secretIds); setError(null);
  }, [request, maxDuration]);

  async function decide() {
    if (!request || permissions.length === 0) return;
    setBusy(true); setError(null);
    try {
      await apiRequest(`/access-requests/${request.id}/decide`, {
        method: 'POST',
        body: {
          decision,
          ...(comment.trim() ? { comment: comment.trim() } : {}),
          ...(decision === 'APPROVED' ? {
            grantedDurationHours: Number(duration), permissions,
            ...(request.scopeType === 'SELECTED_SECRETS' ? { secretIds } : {}),
          } : {}),
        },
      });
      toast(decision === 'APPROVED' ? 'Demande approuvée et accès accordé.' : 'Demande refusée.');
      onClose(); await onDecided();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={!!request} onClose={onClose} title="Traiter la demande d’accès" description={request ? `${request.requesterName} · ${request.environmentName} · ${request.requestedDuration} h demandées` : undefined} size="lg" footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Annuler</Button><Button variant={decision === 'REJECTED' ? 'danger' : 'primary'} onClick={() => void decide()} disabled={busy || permissions.length === 0 || (decision === 'APPROVED' && request?.scopeType === 'SELECTED_SECRETS' && secretIds.length === 0)}>{busy ? 'Décision…' : decision === 'APPROVED' ? 'Approuver et accorder' : 'Refuser la demande'}</Button></>}>
      {request && <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2"><button type="button" className={`rounded-lg border p-3 text-left ${decision === 'APPROVED' ? 'border-[var(--brand)] bg-[var(--brand-tint)]' : 'border-[var(--stroke)]'}`} onClick={() => setDecision('APPROVED')}><span className="flex items-center gap-2 text-xs font-semibold"><Icon name="checkCircle" className="h-4 w-4 text-[var(--green-text)]" />Approuver</span><span className="mt-1 block text-[10px] text-[var(--text-2)]">Crée un accès temporaire.</span></button><button type="button" className={`rounded-lg border p-3 text-left ${decision === 'REJECTED' ? 'border-[var(--red)] bg-[var(--red-tint)]' : 'border-[var(--stroke)]'}`} onClick={() => setDecision('REJECTED')}><span className="flex items-center gap-2 text-xs font-semibold"><Icon name="ban" className="h-4 w-4 text-[var(--red-text)]" />Refuser</span><span className="mt-1 block text-[10px] text-[var(--text-2)]">Aucun accès ne sera accordé.</span></button></div>
        <div className="rounded-lg border border-[var(--stroke)] bg-[var(--surface-2)] p-3"><p className="text-[11px] font-semibold text-[var(--text-2)]">Motif de la demande</p><p className="mt-1 whitespace-pre-wrap text-xs">{request.reason}</p><div className="mt-2 flex flex-wrap gap-2"><Badge variant="info">{scopeLabel(request.scopeType, request.secretIds.length)}</Badge>{request.permissions.map((permission) => <Badge key={permission}>{permission}</Badge>)}</div></div>
        {decision === 'APPROVED' && <>
          <FormField label="Durée accordée (heures)" htmlFor="decision-duration" required hint={`Elle ne peut pas dépasser la demande (${request.requestedDuration} h) ni la politique de l’environnement.`}><Input id="decision-duration" type="number" min={1} max={maxDuration} step={1} required value={duration} onChange={(event) => setDuration(event.target.value)} /></FormField>
          <fieldset><legend className="mb-2 text-xs font-semibold text-[var(--text-2)]">Permissions accordées</legend><div className="grid grid-cols-2 gap-2"><Checkbox label="Lire les valeurs" checked={permissions.includes('READ')} disabled={permissions.includes('EXPORT')} onChange={() => setPermissions((current) => toggleSecretPermission(current, 'READ'))} /><Checkbox label="Exporter" checked={permissions.includes('EXPORT')} onChange={() => setPermissions((current) => toggleSecretPermission(current, 'EXPORT'))} /></div></fieldset>
          {request.scopeType === 'SELECTED_SECRETS' && environment && <SecretPicker projectId={projectId} environment={environment} selected={secretIds} onChange={setSecretIds} />}
        </>}
        <FormField label="Commentaire" htmlFor="decision-comment" hint="Optionnel, communiqué dans le journal d’activité."><Textarea id="decision-comment" maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Précision sur la décision…" /></FormField>
      </div>}
    </Modal>
  );
}

export function AccessPage() {
  const { projectId = '' } = useParams();
  const { detail, refreshProject } = useProject();
  const { user } = useAuth();
  const { toast } = useToast();
  const { project, permissions: projectPermissions } = detail;
  const now = useNow();
  const loader = useCallback(async (): Promise<AccessData> => {
    const [requests, grants] = await Promise.all([
      apiRequest<{ requests: AccessRequest[] }>(`/projects/${projectId}/access-requests`),
      apiRequest<{ grants: Grant[] }>(`/projects/${projectId}/grants`),
    ]);
    return { requests: requests.requests, grants: grants.grants };
  }, [projectId]);
  const { data, loading, error, refresh } = useResource<AccessData>(loader);
  const canApprove = projectCan(projectPermissions, project.role as ProjectRole, 'approve');
  const canRequest = projectPermissions.includes('request');
  const projectMembers = useResource(
    () => canApprove
      ? apiRequest<{ members: ProjectMember[] }>(`/projects/${projectId}/members`)
      : Promise.resolve({ members: [] }),
  );
  const [tab, setTab] = useState<'requests' | 'grants'>('requests');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ALL');
  const [formMode, setFormMode] = useState<AccessMode | null>(null);
  const [decisionRequest, setDecisionRequest] = useState<AccessRequest | null>(null);
  const [cancelRequest, setCancelRequest] = useState<AccessRequest | null>(null);
  const [revokeGrant, setRevokeGrant] = useState<Grant | null>(null);
  const [extendGrant, setExtendGrant] = useState<Grant | null>(null);
  const [extendHours, setExtendHours] = useState('1');
  const [busy, setBusy] = useState<string | null>(null);

  const requests = data?.requests ?? [];
  const grants = data?.grants ?? [];
  const pendingCount = requests.filter((request) => request.status === 'PENDING').length;
  const activeGrants = grants.filter((grant) => grant.status === 'ACTIVE' && new Date(grant.expiresAt).getTime() > now);
  const normalized = query.trim().toLocaleLowerCase('fr');
  const visibleRequests = useMemo(() => requests.filter((request) =>
    (status === 'ALL' || request.status === status) && (!normalized || `${request.requesterName} ${request.requesterEmail} ${request.environmentName} ${request.reason}`.toLocaleLowerCase('fr').includes(normalized)),
  ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [requests, status, normalized]);
  const visibleGrants = useMemo(() => grants.filter((grant) =>
    (status === 'ALL' || grant.status === status) && (!normalized || `${grant.userName} ${grant.userEmail} ${grant.environmentName} ${grant.projectName}`.toLocaleLowerCase('fr').includes(normalized)),
  ).sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()), [grants, status, normalized]);

  async function cancel() {
    if (!cancelRequest) return;
    setBusy('cancel');
    try { await apiRequest(`/access-requests/${cancelRequest.id}/cancel`, { method: 'POST' }); setCancelRequest(null); toast('Demande annulée.'); await refresh(); }
    catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }
  async function revoke() {
    if (!revokeGrant) return;
    setBusy('revoke');
    try { await apiRequest(`/grants/${revokeGrant.id}/revoke`, { method: 'POST' }); setRevokeGrant(null); toast('Accès révoqué.'); await refresh(); }
    catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }
  async function extend() {
    if (!extendGrant) return;
    setBusy('extend');
    try { await apiRequest(`/grants/${extendGrant.id}/extend`, { method: 'POST', body: { durationHours: Number(extendHours) } }); setExtendGrant(null); toast('Accès prolongé.'); await refresh(); }
    catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }
  function openExtend(grant: Grant) {
    const environment = project.environments.find((item) => item.id === grant.environmentId);
    const used = Math.max(0, (new Date(grant.expiresAt).getTime() - new Date(grant.startsAt).getTime()) / 3600000);
    const maximum = Math.max(1, Math.floor((environment?.maxAccessDuration ?? 24) - used));
    setExtendHours(String(Math.min(1, maximum))); setExtendGrant(grant);
  }
  const extendEnvironment = extendGrant ? project.environments.find((item) => item.id === extendGrant.environmentId) : undefined;
  const extendMaximum = extendGrant ? Math.max(1, Math.floor((extendEnvironment?.maxAccessDuration ?? 24) - Math.max(0, (new Date(extendGrant.expiresAt).getTime() - new Date(extendGrant.startsAt).getTime()) / 3600000))) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold tracking-[-.015em]">Accès temporaires</h2><p className="mt-1 text-xs text-[var(--text-2)]">Demandes, approbations et partages limités dans le temps.</p></div><div className="flex flex-wrap gap-2">{canRequest && <Button variant="secondary" size="sm" disabled={!!project.archivedAt || project.environments.length === 0} onClick={() => setFormMode('request')}><Icon name="send" className="h-4 w-4" />Demander un accès</Button>}{canApprove && <Button size="sm" disabled={!!project.archivedAt || project.environments.length === 0} onClick={() => setFormMode('grant')}><Icon name="users" className="h-4 w-4" />Partager un accès</Button>}</div></div>
      <div className="grid gap-3 sm:grid-cols-3">{[{ label: 'Demandes en attente', value: pendingCount, icon: 'clock' as const, variant: 'warning' }, { label: 'Accès actifs', value: activeGrants.length, icon: 'key' as const, variant: 'success' }, { label: 'Accès révoqués', value: grants.filter((grant) => grant.status === 'REVOKED').length, icon: 'ban' as const, variant: 'default' }].map((stat) => <Card key={stat.label} className="flex items-center gap-3 p-4"><span className={`flex h-10 w-10 items-center justify-center rounded-lg ${stat.variant === 'warning' ? 'bg-[var(--amber-tint)] text-[var(--amber-text)]' : stat.variant === 'success' ? 'bg-[var(--green-tint)] text-[var(--green-text)]' : 'bg-[var(--surface-3)] text-[var(--text-2)]'}`}><Icon name={stat.icon} className="h-5 w-5" /></span><div><p className="text-2xl font-bold leading-6">{stat.value}</p><p className="text-[11px] text-[var(--text-2)]">{stat.label}</p></div></Card>)}</div>
      <Card className="overflow-hidden">
        <div className="tabs !px-3" role="tablist" aria-label="Types d’accès"><button type="button" role="tab" aria-selected={tab === 'requests'} className={`tab${tab === 'requests' ? ' active' : ''}`} onClick={() => { setTab('requests'); setStatus('ALL'); setQuery(''); }}><Icon name="send" className="h-4 w-4" />Demandes{pendingCount > 0 && <Badge variant="warning">{pendingCount}</Badge>}</button><button type="button" role="tab" aria-selected={tab === 'grants'} className={`tab${tab === 'grants' ? ' active' : ''}`} onClick={() => { setTab('grants'); setStatus('ALL'); setQuery(''); }}><Icon name="key" className="h-4 w-4" />Partages et accès actifs</button></div>
        <div className="filter-bar"><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tab === 'requests' ? 'Rechercher une demande…' : 'Rechercher un accès…'} aria-label="Rechercher dans les accès" /><Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filtrer par statut"><option value="ALL">Tous les statuts</option>{tab === 'requests' ? <><option value="PENDING">En attente</option><option value="APPROVED">Approuvées</option><option value="REJECTED">Refusées</option><option value="CANCELLED">Annulées</option><option value="EXPIRED">Expirées</option></> : <><option value="ACTIVE">Actifs</option><option value="EXPIRED">Expirés</option><option value="REVOKED">Révoqués</option></>}</Select><Button variant="ghost" size="sm" className="ml-auto" onClick={() => void refresh()}><Icon name="refresh" className="h-3.5 w-3.5" />Actualiser</Button></div>
        {loading && !data ? <LoadingState label="Chargement des accès…" /> : error ? <ErrorState message={error} onRetry={() => void refresh()} /> : tab === 'requests' ? (
          visibleRequests.length === 0 ? <EmptyState icon="send" title="Aucune demande" description={canApprove ? 'Les demandes d’accès de ce projet apparaîtront ici.' : 'Vos demandes d’accès apparaîtront ici.'} action={canRequest ? <Button size="sm" variant="secondary" disabled={!!project.archivedAt || project.environments.length === 0} onClick={() => setFormMode('request')}>Demander un accès</Button> : undefined} /> : <TableWrap><Table label="Demandes d’accès"><thead><tr><th>Demandeur</th><th>Environnement</th><th>Périmètre et droits</th><th>Durée</th><th>Statut</th><th>Date</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
            {visibleRequests.map((request) => <tr key={request.id}><td><div className="flex items-center gap-2.5"><span className="avatar sm">{initials(request.requesterName)}</span><div><p className="font-semibold">{request.requesterName}</p><p className="text-[10px] text-[var(--text-2)]">{request.requesterEmail}</p></div></div></td><td><span className="font-medium capitalize">{request.environmentName}</span></td><td><span className="block text-[11px]">{scopeLabel(request.scopeType, request.secretIds.length)}</span><span className="mt-1 block text-[10px] text-[var(--text-2)]">{request.permissions.join(' · ')}</span></td><td>{request.requestedDuration} h</td><td><Badge variant={requestVariant(request.status)}>{requestStatus(request.status)}</Badge></td><td className="whitespace-nowrap text-[var(--text-2)]">{formatDate(request.createdAt)}</td><td className="row-actions">{request.status === 'PENDING' && canApprove && <button type="button" className="icon-button" onClick={() => setDecisionRequest(request)} aria-label={`Traiter la demande de ${request.requesterName}`} title="Approuver ou refuser"><Icon name="checkCircle" className="h-4 w-4" /></button>}{request.status === 'PENDING' && request.requesterId === user?.id && <button type="button" className="icon-button danger" onClick={() => setCancelRequest(request)} aria-label="Annuler ma demande" title="Annuler"><Icon name="ban" className="h-4 w-4" /></button>}</td></tr>)}
          </tbody></Table></TableWrap>
        ) : visibleGrants.length === 0 ? <EmptyState icon="key" title="Aucun accès" description="Les partages et accès temporaires de ce projet apparaîtront ici." /> : <TableWrap><Table label="Accès temporaires"><thead><tr><th>Bénéficiaire</th><th>Environnement</th><th>Périmètre et droits</th><th>Expiration</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {visibleGrants.map((grant) => {
            const active = grant.status === 'ACTIVE' && new Date(grant.expiresAt).getTime() > now;
            const seconds = Math.max(0, Math.floor((new Date(grant.expiresAt).getTime() - now) / 1000));
            return <tr key={grant.id}><td><div className="flex items-center gap-2.5"><span className="avatar sm">{initials(grant.userName)}</span><div><p className="font-semibold">{grant.userName}</p><p className="text-[10px] text-[var(--text-2)]">{grant.userEmail}</p><p className="text-[9.5px] text-[var(--text-3)]">Accordé par {grant.grantedByName}</p></div></div></td><td><span className="font-medium capitalize">{grant.environmentName}</span></td><td><span className="block text-[11px]">{scopeLabel(grant.scopeType, grant.secretIds.length)}</span><span className="mt-1 block text-[10px] text-[var(--text-2)]">{grant.permissions.join(' · ')}</span></td><td><span className="block whitespace-nowrap text-[11px]">{formatDate(grant.expiresAt)}</span>{active && <span className={`mt-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${seconds < 3600 ? 'text-[var(--amber-text)]' : 'text-[var(--green-text)]'}`}><Icon name="clock" className="h-3 w-3" />{formatCountdown(seconds)}</span>}</td><td><Badge variant={active ? 'success' : grant.status === 'REVOKED' ? 'danger' : 'default'}>{active ? 'Actif' : grant.status === 'REVOKED' ? 'Révoqué' : 'Expiré'}</Badge></td><td className="row-actions">{active && canApprove && <><button type="button" className="icon-button" onClick={() => openExtend(grant)} aria-label={`Prolonger l’accès de ${grant.userName}`} title="Prolonger"><Icon name="clock" className="h-4 w-4" /></button><button type="button" className="icon-button danger" onClick={() => setRevokeGrant(grant)} aria-label={`Révoquer l’accès de ${grant.userName}`} title="Révoquer"><Icon name="ban" className="h-4 w-4" /></button></>}</td></tr>;
          })}
        </tbody></Table></TableWrap>}
      </Card>
      <AccessFormDrawer open={!!formMode} onClose={() => setFormMode(null)} mode={formMode ?? 'request'} projectId={projectId} environments={project.environments} members={projectMembers.data?.members ?? []} onSaved={async () => { await refresh(); await refreshProject(); }} />
      <DecisionModal request={decisionRequest} projectId={projectId} onClose={() => setDecisionRequest(null)} onDecided={async () => { await refresh(); await refreshProject(); }} />
      <ConfirmDialog open={!!cancelRequest} onClose={() => setCancelRequest(null)} onConfirm={() => void cancel()} title="Annuler cette demande ?" description="La demande ne pourra plus être approuvée." confirmLabel="Annuler la demande" danger busy={busy === 'cancel'} />
      <ConfirmDialog open={!!revokeGrant} onClose={() => setRevokeGrant(null)} onConfirm={() => void revoke()} title="Révoquer cet accès ?" description={`${revokeGrant?.userName ?? ''} ne pourra plus lire ou exporter les secrets concernés.`} confirmLabel="Révoquer l’accès" danger busy={busy === 'revoke'} />
      <Modal open={!!extendGrant} onClose={() => setExtendGrant(null)} title="Prolonger l’accès" description={extendGrant ? `${extendGrant.userName} · ${extendGrant.environmentName} · expiration actuelle : ${formatDate(extendGrant.expiresAt)}` : undefined} size="sm" footer={<><Button variant="secondary" onClick={() => setExtendGrant(null)} disabled={busy === 'extend'}>Annuler</Button><Button onClick={() => void extend()} disabled={busy === 'extend' || Number(extendHours) < 1 || Number(extendHours) > extendMaximum}>{busy === 'extend' ? 'Prolongation…' : 'Prolonger l’accès'}</Button></>}><FormField label="Durée supplémentaire (heures)" htmlFor="extend-hours" required hint={`Maximum restant avant le plafond de l’environnement (${extendEnvironment?.maxAccessDuration ?? 24} h) : ${extendMaximum} h.`}><Input id="extend-hours" data-autofocus type="number" min={1} max={extendMaximum} step={1} value={extendHours} onChange={(event) => setExtendHours(event.target.value)} /></FormField></Modal>
    </div>
  );
}
