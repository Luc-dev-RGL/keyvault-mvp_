import { useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { useOrganizations } from '@/context/organization-context';
import { useToast } from '@/context/toast-context';
import { useNow, useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { errorMessage, formatCountdown, formatShortDate, initials, notificationLabels } from '@/lib/format';
import type { Activity, Grant, Notification, Organization, Project } from '@/lib/types';
import { CreateOrganizationModal, CreateProjectModal } from '@/components/create-entity-modals';
import { Icon, type IconName } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { PageHeader, SectionHeading } from '@/components/ui/page-header';
import { useState } from 'react';

interface DashboardData {
  organizations: Organization[];
  projects: Project[];
  grants: Grant[];
  notifications: Notification[];
  activity: Activity[];
  unreadCount: number;
}

function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    'secret.created': 'Secret créé', 'secret.updated': 'Secret modifié', 'secret.deleted': 'Secret supprimé',
    'secret.revealed': 'Secret révélé', 'secret.exported': 'Export du coffre', 'secret.imported': 'Import terminé',
    'access.requested': 'Accès demandé', 'access.approved': 'Accès approuvé', 'access.rejected': 'Accès refusé',
    'access.granted': 'Accès accordé', 'access.revoked': 'Accès révoqué', 'access.extended': 'Accès prolongé',
    'project.created': 'Projet créé', 'project.archived': 'Projet archivé', 'project.member_added': 'Membre ajouté',
    'project.member_removed': 'Membre retiré', 'invitation.sent': 'Invitation envoyée',
  };
  return labels[action] ?? action;
}

function Countdown({ expiresAt }: { expiresAt: string }) {
  const now = useNow();
  const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold ${remaining < 3600 ? 'text-[var(--amber-text)]' : 'text-[var(--green-text)]'}`}>
      <Icon name="clock" className="h-3.5 w-3.5" />{remaining > 0 ? formatCountdown(remaining) : 'Expiré'}
    </span>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { organization, organizations } = useOrganizations();
  const { toast } = useToast();
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const loader = useCallback(async (): Promise<DashboardData> => {
    const [orgData, projectData, grantData, notificationData] = await Promise.all([
      apiRequest<{ organizations: Organization[] }>('/organizations'),
      apiRequest<{ projects: Project[] }>('/projects'),
      apiRequest<{ grants: Grant[] }>('/me/grants'),
      apiRequest<{ notifications: Notification[]; unreadCount: number }>('/me/notifications'),
    ]);
    const projects = [...projectData.projects].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    let activity: Activity[] = [];
    if (projects[0]) {
      try {
        const data = await apiRequest<{ activity: Activity[] }>(`/projects/${projects[0].id}/activity`);
        activity = data.activity;
      } catch {
        // L'activité est secondaire : le tableau de bord reste utilisable sans elle.
      }
    }
    return {
      organizations: orgData.organizations,
      projects,
      grants: grantData.grants,
      notifications: notificationData.notifications,
      unreadCount: notificationData.unreadCount,
      activity,
    };
  }, []);
  const { data, loading, error, refresh } = useResource<DashboardData>(loader);
  const canCreateProject = organizations.some((org) => org.role === 'OWNER' || org.role === 'ADMIN');
  const projectOrganizationId = organization && (organization.role === 'OWNER' || organization.role === 'ADMIN') ? organization.id : undefined;

  const stats = useMemo(() => {
    if (!data) return [];
    const now = Date.now();
    return [
      { label: 'Organisations', value: data.organizations.length, icon: 'building' as IconName, detail: 'Espaces accessibles' },
      { label: 'Projets actifs', value: data.projects.filter((project) => !project.archivedAt).length, icon: 'folder' as IconName, detail: `${data.projects.filter((project) => project.archivedAt).length} archivé(s)` },
      { label: 'Secrets gérés', value: data.projects.reduce((total, project) => total + project.secretCount, 0), icon: 'key' as IconName, detail: 'Tous environnements confondus' },
      { label: 'Accès actifs', value: data.grants.filter((grant) => grant.status === 'ACTIVE' && new Date(grant.expiresAt).getTime() > now).length, icon: 'clock' as IconName, detail: 'Durée limitée, révocables' },
    ];
  }, [data]);

  const activeGrants = useMemo(
    () => (data?.grants ?? []).filter((grant) => grant.status === 'ACTIVE' && new Date(grant.expiresAt).getTime() > Date.now()).slice(0, 5),
    [data],
  );

  async function markRead(id: string) {
    try {
      await apiRequest(`/me/notifications/${id}/read`, { method: 'POST' });
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Vue d’ensemble"
        title={`Bonjour, ${user?.name.split(/\s+/)[0] ?? 'vous'}`}
        description="Retrouvez vos projets, vos secrets et les accès temporaires en cours depuis un seul espace."
        actions={
          <>
            <Button variant="secondary" onClick={() => setCreateOrgOpen(true)}><Icon name="plus" className="h-4 w-4" />Organisation</Button>
            <Button onClick={() => setCreateProjectOpen(true)} disabled={!canCreateProject} title={canCreateProject ? undefined : 'Seuls les propriétaires et administrateurs peuvent créer un projet'}><Icon name="plus" className="h-4 w-4" />Projet</Button>
          </>
        }
      />

      {loading && !data ? <Card><LoadingState label="Chargement de votre espace…" /></Card> : error ? <Card><ErrorState message={error} onRetry={() => void refresh()} /></Card> : data && (
        <div className="space-y-5">
          {organization && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
              <span>Organisation sélectionnée :</span><Badge variant="info"><Icon name="building" className="h-3 w-3" />{organization.name}</Badge>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((stat) => (
              <Card key={stat.label} className="stat-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="stat-label">{stat.label}</p>
                    <p className="stat-value">{stat.value}</p>
                    <p className="mt-2 text-[10.5px] text-[var(--text-3)]">{stat.detail}</p>
                  </div>
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--brand-soft)] bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name={stat.icon} className="h-[18px] w-[18px]" /></span>
                </div>
              </Card>
            ))}
          </div>

          {data.organizations.length === 0 && (
            <Alert variant="info">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><strong>Commencez par une organisation.</strong><span className="ml-1">Vous pourrez ensuite créer des projets et inviter votre équipe.</span></div>
                <Button size="sm" onClick={() => setCreateOrgOpen(true)}>Créer une organisation</Button>
              </div>
            </Alert>
          )}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
            <Card className="overflow-hidden">
              <SectionHeading title="Projets récents" description="Les derniers projets mis à jour" action={<Link className="text-[11px] font-semibold text-[var(--brand-strong)] hover:underline" to="/projets">Tous les projets</Link>} />
              {data.projects.length === 0 ? (
                <EmptyState icon="folder" title="Aucun projet" description="Créez un projet pour organiser vos variables par environnement." action={<Button size="sm" onClick={() => setCreateProjectOpen(true)} disabled={!canCreateProject}><Icon name="plus" className="h-4 w-4" />Créer un projet</Button>} />
              ) : (
                <ul className="divide-y divide-[var(--divider)]">
                  {data.projects.slice(0, 5).map((project) => (
                    <li key={project.id}>
                      <Link to={`/projets/${project.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-[var(--brand-tint)] sm:px-5">
                        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg border border-[var(--stroke)] bg-[var(--surface-2)] text-[var(--brand-strong)]"><Icon name="folder" className="h-5 w-5" /></span>
                        <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-xs font-semibold">{project.name}</span>{project.archivedAt && <Badge>Archivé</Badge>}</span><span className="mt-0.5 block truncate text-[11px] text-[var(--text-2)]">{project.description || project.slug}</span></span>
                        <span className="hidden text-right sm:block"><span className="block text-[11px] font-semibold">{project.secretCount} secret{project.secretCount > 1 ? 's' : ''}</span><span className="block text-[10px] text-[var(--text-3)]">{formatShortDate(project.updatedAt)}</span></span>
                        <Icon name="chevronRight" className="h-4 w-4 text-[var(--text-3)]" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="overflow-hidden">
              <SectionHeading title="Accès en cours" description="Expiration automatique des droits" action={<Badge variant="success">{activeGrants.length} actif{activeGrants.length > 1 ? 's' : ''}</Badge>} />
              {activeGrants.length === 0 ? (
                <EmptyState icon="clock" title="Aucun accès actif" description="Les accès temporaires qui vous sont accordés apparaîtront ici." />
              ) : (
                <ul className="divide-y divide-[var(--divider)]">
                  {activeGrants.map((grant) => (
                    <li key={grant.id} className="px-4 py-3.5">
                      <div className="flex items-start gap-2.5">
                        <span className="avatar sm">{initials(grant.userName)}</span>
                        <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{grant.userName}</p><p className="truncate text-[11px] text-[var(--text-2)]">{grant.projectName} · {grant.environmentName}</p><div className="mt-1.5"><Countdown expiresAt={grant.expiresAt} /></div></div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Link to="/projets" className="flex items-center justify-center gap-1.5 border-t border-[var(--divider)] py-2.5 text-[11px] font-semibold text-[var(--brand-strong)] hover:bg-[var(--brand-tint)]">Gérer les accès<Icon name="arrowRight" className="h-3.5 w-3.5" /></Link>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="overflow-hidden">
              <SectionHeading title="Notifications" description={`${data.unreadCount} non lue${data.unreadCount > 1 ? 's' : ''}`} action={<Link className="text-[11px] font-semibold text-[var(--brand-strong)] hover:underline" to="/notifications">Tout voir</Link>} />
              {data.notifications.length === 0 ? <EmptyState icon="bell" title="Vous êtes à jour" description="Aucune notification pour le moment." /> : (
                <ul className="divide-y divide-[var(--divider)]">
                  {data.notifications.slice(0, 4).map((notification) => (
                    <li key={notification.id} className={`flex items-center gap-3 px-4 py-3 ${!notification.readAt ? 'bg-[var(--brand-tint)]' : ''}`}>
                      <span className="h-2 w-2 flex-none rounded-full bg-[var(--brand)]" style={{ opacity: notification.readAt ? 0 : 1 }} />
                      <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{notificationLabels[notification.type] ?? 'Notification'}</p><p className="mt-0.5 text-[10px] text-[var(--text-3)]">{notification.organizationName} · {formatShortDate(notification.createdAt)}</p></div>
                      {!notification.readAt && <button type="button" className="text-[10px] font-semibold text-[var(--brand-strong)] hover:underline" onClick={() => void markRead(notification.id)}>Marquer lu</button>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="overflow-hidden">
              <SectionHeading title="Activité récente" description={data.projects[0] ? `Dans ${data.projects[0].name}` : 'Journal du projet'} />
              {data.activity.length === 0 ? <EmptyState icon="history" title="Aucune activité à afficher" description="Les actions réalisées sur vos projets apparaîtront ici." /> : (
                <ul className="divide-y divide-[var(--divider)]">
                  {data.activity.slice(0, 4).map((item) => (
                    <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                      <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-full ${item.result === 'SUCCESS' ? 'bg-[var(--green-tint)] text-[var(--green-text)]' : 'bg-[var(--red-tint)] text-[var(--red-text)]'}`}><Icon name={item.result === 'SUCCESS' ? 'check' : 'warning'} className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1"><p className="truncate text-xs"><span className="font-semibold">{item.actorName}</span> · {actionLabel(item.action)}</p><p className="mt-0.5 text-[10px] text-[var(--text-3)]">{formatShortDate(item.createdAt)}</p></div>
                      <Badge variant={item.result === 'SUCCESS' ? 'success' : 'danger'}>{item.result === 'SUCCESS' ? 'Succès' : item.result === 'DENIED' ? 'Refusé' : 'Échec'}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-[10px] text-[var(--text-3)]"><span className="inline-flex items-center gap-1.5"><Icon name="database" className="h-3 w-3" />PostgreSQL local</span><span className="inline-flex items-center gap-1.5"><Icon name="lock" className="h-3 w-3" />Chiffrement AES-256-GCM côté serveur</span><span className="inline-flex items-center gap-1.5"><Icon name="clock" className="h-3 w-3" />Accès temporaires</span></div>
        </div>
      )}
      <CreateOrganizationModal open={createOrgOpen} onClose={() => setCreateOrgOpen(false)} onCreated={() => void refresh()} />
      <CreateProjectModal open={createProjectOpen} onClose={() => setCreateProjectOpen(false)} organizationId={projectOrganizationId} onCreated={() => void refresh()} />
    </>
  );
}
