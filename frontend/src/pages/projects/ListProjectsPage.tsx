import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useOrganizations } from '@/context/organization-context';
import { useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { formatShortDate, projectRoleLabels } from '@/lib/format';
import type { Project, ProjectRole } from '@/lib/types';
import { CreateProjectModal } from '@/components/create-entity-modals';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ResourceState, Table, TableWrap } from '@/components/ui/states';
import { SearchInput, Select } from '@/components/ui/form';

export function ListProjectsPage() {
  const { organization, organizations } = useOrganizations();
  const loader = useCallback(() => apiRequest<{ projects: Project[] }>('/projects'), []);
  const { data, loading, error, refresh } = useResource(loader);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<'ALL' | ProjectRole>('ALL');
  const [archived, setArchived] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [createOpen, setCreateOpen] = useState(false);
  const projects = data?.projects ?? [];
  const canCreateProject = organizations.some((org) => org.role === 'OWNER' || org.role === 'ADMIN');
  const projectOrganizationId = organization && (organization.role === 'OWNER' || organization.role === 'ADMIN') ? organization.id : undefined;
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr');
    return projects.filter((project) =>
      (archived === 'ALL' || !project.archivedAt) &&
      (role === 'ALL' || project.role === role) &&
      (!normalized || `${project.name} ${project.description ?? ''} ${project.slug}`.toLocaleLowerCase('fr').includes(normalized)),
    ).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [projects, query, role, archived]);

  return (
    <>
      <PageHeader
        title="Projets"
        description="Consultez les projets accessibles, ouvrez leur coffre et gérez leurs environnements."
        actions={<Button onClick={() => setCreateOpen(true)} disabled={!canCreateProject} title={canCreateProject ? undefined : 'Seuls les propriétaires et administrateurs peuvent créer un projet'}><Icon name="plus" className="h-4 w-4" />Créer un projet</Button>}
      />
      {organization && <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]"><Badge variant="info"><Icon name="building" className="h-3 w-3" />{organization.name}</Badge><span>La liste inclut tous les projets que vous pouvez consulter.</span></div>}
      <Card className="overflow-hidden">
        <div className="filter-bar">
          <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un projet…" aria-label="Rechercher un projet" />
          <Select value={role} onChange={(event) => setRole(event.target.value as 'ALL' | ProjectRole)} aria-label="Filtrer par rôle"><option value="ALL">Tous les rôles</option><option value="MANAGER">Gestionnaire</option><option value="DEVELOPER">Développeur</option><option value="READER">Lecteur</option><option value="OBSERVER">Observateur</option></Select>
          <Select value={archived} onChange={(event) => setArchived(event.target.value as 'ACTIVE' | 'ALL')} aria-label="Filtrer les projets archivés"><option value="ACTIVE">Projets actifs</option><option value="ALL">Tous les statuts</option></Select>
          <span className="ml-auto text-[11px] text-[var(--text-3)]">{filtered.length} projet{filtered.length > 1 ? 's' : ''}</span>
        </div>
        <ResourceState
          loading={loading}
          error={error}
          empty={projects.length === 0}
          onRetry={() => void refresh()}
          emptyContent={<EmptyState icon="folder" title="Aucun projet accessible" description="Créez un projet dans l’une de vos organisations pour commencer." action={<Button size="sm" onClick={() => setCreateOpen(true)} disabled={!canCreateProject}>Créer un projet</Button>} />}
        >
          {filtered.length === 0 ? <EmptyState icon="search" title="Aucun projet ne correspond" description="Modifiez votre recherche ou les filtres." /> : (
            <TableWrap><Table label="Liste des projets"><thead><tr><th>Projet</th><th>Votre rôle</th><th>Environnements</th><th>Secrets</th><th>Membres</th><th>Mise à jour</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
              {filtered.map((project) => (
                <tr key={project.id}>
                  <td><Link to={`/projets/${project.id}`} className="flex items-center gap-3 hover:no-underline"><span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name="folder" className="h-[18px] w-[18px]" /></span><span className="min-w-0"><span className="flex items-center gap-2 font-semibold text-[var(--text)]"><span className="max-w-56 truncate">{project.name}</span>{project.archivedAt && <Badge>Archivé</Badge>}</span><span className="mt-0.5 block max-w-72 truncate text-[10.5px] font-normal text-[var(--text-2)]">{project.description || project.slug}</span></span></Link></td>
                  <td><Badge variant={project.role === 'MANAGER' ? 'info' : 'default'}>{projectRoleLabels[project.role]}</Badge></td><td>{project.environments.length}</td><td className="font-semibold">{project.secretCount}</td><td>{project.memberCount}</td><td className="whitespace-nowrap text-[var(--text-2)]">{formatShortDate(project.updatedAt)}</td>
                  <td className="row-actions"><Link to={`/projets/${project.id}`} className="icon-button" aria-label={`Ouvrir ${project.name}`}><Icon name="chevronRight" className="h-4 w-4" /></Link></td>
                </tr>
              ))}
            </tbody></Table></TableWrap>
          )}
        </ResourceState>
      </Card>
      <CreateProjectModal open={createOpen} onClose={() => setCreateOpen(false)} organizationId={projectOrganizationId} onCreated={() => void refresh()} />
    </>
  );
}
