import { useCallback, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { apiRequest } from '@/lib/api';
import { useResource } from '@/hooks/use-resource';
import { formatShortDate, projectRoleLabels } from '@/lib/format';
import type { ProjectDetail } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Icon, type IconName } from '@/components/icons';

export interface ProjectOutletContext {
  detail: ProjectDetail;
  refreshProject: () => Promise<ProjectDetail | null>;
}

const tabs: { suffix: string; label: string; icon: IconName; capability?: string }[] = [
  { suffix: 'coffre', label: 'Coffre', icon: 'key', capability: 'metadata' },
  { suffix: 'acces', label: 'Accès temporaires', icon: 'clock', capability: 'request' },
  { suffix: 'activite', label: 'Activité', icon: 'history', capability: 'activity' },
  { suffix: 'membres', label: 'Membres', icon: 'users', capability: 'members' },
  { suffix: 'parametres', label: 'Paramètres', icon: 'settings', capability: 'manage' },
];

type GuardedProjectSection = 'metadata' | 'access' | 'activity' | 'members' | 'manage';

export function ProjectRouteGuard({ capability, children }: { capability: GuardedProjectSection; children: ReactNode }) {
  const { detail } = useProject();
  const { permissions } = detail;
  const allowed = capability === 'access'
    ? permissions.includes('request') || permissions.includes('grant')
    : permissions.includes(capability);
  return allowed ? children : <Navigate to={`/projets/${detail.project.id}/activite`} replace />;
}

export function ProjectLayout() {
  const { projectId = '' } = useParams();
  return <ProjectLayoutContent key={projectId} />;
}

function ProjectLayoutContent() {
  const { projectId = '' } = useParams();
  const loader = useCallback(
    () => apiRequest<ProjectDetail>(`/projects/${projectId}`),
    [projectId],
  );
  const { data, loading, error, refresh } = useResource<ProjectDetail>(loader);

  if (loading && !data) {
    return <Card><LoadingState label="Chargement du projet…" /></Card>;
  }
  if (error || !data) {
    return <Card><ErrorState message={error ?? 'Projet introuvable.'} onRetry={() => void refresh()} /></Card>;
  }

  const { project, permissions } = data;
  const firstEnvironment = project.environments[0];
  const visibleTabs = tabs.filter((tab) =>
    tab.suffix === 'acces'
      ? permissions.includes('request') || permissions.includes('grant')
      : !tab.capability || permissions.includes(tab.capability),
  );

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant={project.archivedAt ? 'default' : 'success'}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" />{project.archivedAt ? 'Archivé' : 'Actif'}
            </Badge>
            <span className="text-[11px] text-[var(--text-3)]">Créé le {formatShortDate(project.createdAt)}</span>
          </div>
          <h1 className="truncate text-[28px] font-bold leading-tight tracking-[-.025em]">{project.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
            <span className="key-value rounded bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px]">{project.slug}</span>
            <span>·</span><span>{projectRoleLabels[project.role]}</span>
            <span>·</span><span>{project.secretCount} secret{project.secretCount > 1 ? 's' : ''}</span>
            <span>·</span><span>{project.memberCount} membre{project.memberCount > 1 ? 's' : ''}</span>
          </div>
          {project.description && <p className="mt-3 max-w-3xl text-[13px] leading-5 text-[var(--text-2)]">{project.description}</p>}
        </div>
        {firstEnvironment && !project.archivedAt && permissions.includes('metadata') && (
          <NavLink className="inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md bg-[#0078d4] px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#106ebe] hover:no-underline dark:bg-[#2b88d8]" to={`/projets/${project.id}/coffre/${firstEnvironment.id}`}>
            <Icon name="key" className="h-4 w-4" />Ouvrir le coffre
          </NavLink>
        )}
      </div>
      <nav className="tabs mb-5 rounded-t-lg border-x border-t border-[var(--stroke)] bg-[var(--surface-solid)]" aria-label="Sections du projet">
        {visibleTabs.map((tab) => (
          <NavLink
            key={tab.suffix}
            to={tab.suffix === 'coffre' && firstEnvironment ? `/projets/${project.id}/coffre/${firstEnvironment.id}` : `/projets/${project.id}/${tab.suffix}`}
            className={({ isActive }) => `tab${isActive ? ' active' : ''}`}
          >
            <Icon name={tab.icon} className="h-4 w-4" />{tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={{ detail: data, refreshProject: refresh } satisfies ProjectOutletContext} />
    </section>
  );
}

export function useProject(): ProjectOutletContext {
  return useOutletContext<ProjectOutletContext>();
}
