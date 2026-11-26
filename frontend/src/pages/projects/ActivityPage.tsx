import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useProject } from '@/components/layout/ProjectLayout';
import { useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { formatDate, initials } from '@/lib/format';
import type { Activity } from '@/lib/types';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { SearchInput, Select } from '@/components/ui/form';
import { EmptyState, ErrorState, LoadingState, Table, TableWrap } from '@/components/ui/states';

const actionLabels: Record<string, string> = {
  'secret.created': 'Création d’un secret', 'secret.updated': 'Modification d’un secret', 'secret.deleted': 'Suppression d’un secret',
  'secret.revealed': 'Révélation d’un secret', 'secret.exported': 'Export du coffre', 'secret.imported': 'Import du coffre',
  'access.requested': 'Demande d’accès', 'access.approved': 'Approbation d’accès', 'access.rejected': 'Refus d’accès',
  'access.granted': 'Création d’un accès', 'access.revoked': 'Révocation d’un accès', 'access.extended': 'Prolongation d’un accès',
  'access.request_cancelled': 'Annulation d’une demande',
  'project.created': 'Création du projet', 'project.updated': 'Modification du projet', 'project.archived': 'Archivage du projet',
  'environment.updated': 'Modification d’un environnement', 'project.member_added': 'Ajout d’un membre', 'project.member_removed': 'Retrait d’un membre',
  'project.member_role_updated': 'Changement de rôle', 'invitation.sent': 'Envoi d’une invitation', 'invitation.renewed': 'Renouvellement d’une invitation',
  'invitation.revoked': 'Révocation d’une invitation', 'organization.ownership_transferred': 'Transfert de propriété',
};

export function ActivityPage() {
  const { projectId = '' } = useParams();
  const { detail } = useProject();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('ALL');
  const [result, setResult] = useState('ALL');
  const loader = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (action !== 'ALL') params.set('action', action);
    if (result !== 'ALL') params.set('result', result);
    return apiRequest<{ activity: Activity[] }>(`/projects/${projectId}/activity${params.size ? `?${params.toString()}` : ''}`);
  }, [projectId, query, action, result]);
  const { data, loading, error, refresh } = useResource<{ activity: Activity[] }>(loader);

  useEffect(() => { void refresh(); }, [query, action, result, refresh]);

  const activity = useMemo(() => data?.activity ?? [], [data]);
  const knownActions = useMemo(() => {
    const values = new Set(Object.keys(actionLabels));
    activity.forEach((item) => values.add(item.action));
    return [...values].sort();
  }, [activity]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold tracking-[-.015em]">Activité du projet</h2><p className="mt-1 text-xs text-[var(--text-2)]">Journal simple des actions et de leur résultat, sans valeur de secret.</p></div><Button variant="secondary" size="sm" onClick={() => void refresh()}><Icon name="refresh" className="h-4 w-4" />Actualiser</Button></div>
      <Card className="overflow-hidden">
        <div className="filter-bar"><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher dans le journal…" aria-label="Rechercher dans l’activité" /><Select value={action} onChange={(event) => setAction(event.target.value)} aria-label="Filtrer par action"><option value="ALL">Toutes les actions</option>{knownActions.map((value) => <option key={value} value={value}>{actionLabels[value] ?? value}</option>)}</Select><Select value={result} onChange={(event) => setResult(event.target.value)} aria-label="Filtrer par résultat"><option value="ALL">Tous les résultats</option><option value="SUCCESS">Succès</option><option value="DENIED">Refusé</option><option value="FAILURE">Échec</option></Select><span className="ml-auto text-[11px] text-[var(--text-3)]">{activity.length} événement(s)</span></div>
        {loading && !data ? <LoadingState label="Chargement de l’activité…" /> : error ? <ErrorState message={error} onRetry={() => void refresh()} /> : activity.length === 0 ? <EmptyState icon="history" title="Aucune activité à afficher" description="Les actions correspondant à vos filtres apparaîtront ici." /> : <TableWrap><Table label="Journal d’activité du projet"><thead><tr><th>Acteur</th><th>Action</th><th>Cible</th><th>Environnement</th><th>Résultat</th><th>Date</th></tr></thead><tbody>
          {activity.map((item) => {
            const environment = detail.project.environments.find((env) => env.id === item.environmentId);
            return <tr key={item.id}><td><div className="flex items-center gap-2"><span className="avatar sm">{initials(item.actorName)}</span><span className="font-medium">{item.actorName}</span></div></td><td><span className="inline-flex items-center gap-2"><Icon name={item.action.startsWith('access.') ? 'clock' : item.action.startsWith('secret.') ? 'key' : 'history'} className="h-3.5 w-3.5 text-[var(--text-3)]" />{actionLabels[item.action] ?? item.action}</span></td><td>{item.targetId ? <span className="key-value text-[10px] text-[var(--text-2)]" title={item.targetId}>{item.targetId.slice(0, 8)}…</span> : '—'}</td><td>{environment ? <span className="capitalize">{environment.name}</span> : '—'}</td><td><Badge variant={item.result === 'SUCCESS' ? 'success' : item.result === 'DENIED' ? 'warning' : 'danger'}>{item.result === 'SUCCESS' ? 'Succès' : item.result === 'DENIED' ? 'Refusé' : 'Échec'}</Badge></td><td className="whitespace-nowrap text-[var(--text-2)]">{formatDate(item.createdAt)}</td></tr>;
          })}
        </tbody></Table></TableWrap>}
      </Card>
    </div>
  );
}
