import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { formatShortDate, organizationRoleLabels } from '@/lib/format';
import type { Organization, OrganizationRole } from '@/lib/types';
import { CreateOrganizationModal } from '@/components/create-entity-modals';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ResourceState, Table, TableWrap } from '@/components/ui/states';
import { SearchInput, Select } from '@/components/ui/form';

export function ListOrganizationsPage() {
  const navigate = useNavigate();
  const loader = useCallback(() => apiRequest<{ organizations: Organization[] }>('/organizations'), []);
  const { data, loading, error, refresh } = useResource(loader);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<'ALL' | OrganizationRole>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const organizations = data?.organizations ?? [];
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr');
    return organizations.filter((org) =>
      (role === 'ALL' || org.role === role) && (!normalized || `${org.name} ${org.slug}`.toLocaleLowerCase('fr').includes(normalized)),
    );
  }, [organizations, query, role]);

  return (
    <>
      <PageHeader
        title="Organisations"
        description="Gérez vos espaces collaboratifs, les rôles de vos membres et les projets associés."
        actions={<Button onClick={() => setCreateOpen(true)}><Icon name="plus" className="h-4 w-4" />Créer une organisation</Button>}
      />
      <Card className="overflow-hidden">
        <div className="filter-bar">
          <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une organisation…" aria-label="Rechercher une organisation" />
          <Select value={role} onChange={(event) => setRole(event.target.value as 'ALL' | OrganizationRole)} aria-label="Filtrer par rôle">
            <option value="ALL">Tous les rôles</option>
            <option value="OWNER">Propriétaire</option><option value="ADMIN">Administrateur</option><option value="MEMBER">Membre</option>
          </Select>
          <span className="ml-auto text-[11px] text-[var(--text-3)]">{filtered.length} organisation{filtered.length > 1 ? 's' : ''}</span>
        </div>
        <ResourceState
          loading={loading}
          error={error}
          empty={organizations.length === 0}
          onRetry={() => void refresh()}
          emptyContent={<EmptyState icon="building" title="Aucune organisation" description="Créez votre première organisation pour commencer à gérer des projets et des secrets." action={<Button onClick={() => setCreateOpen(true)}><Icon name="plus" className="h-4 w-4" />Créer une organisation</Button>} />}
        >
          {filtered.length === 0 ? <EmptyState icon="search" title="Aucun résultat" description="Modifiez votre recherche ou le filtre de rôle." /> : (
            <TableWrap>
              <Table label="Liste des organisations">
                <thead><tr><th>Organisation</th><th>Votre rôle</th><th>Projets</th><th>Membres</th><th>Mise à jour</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {filtered.map((org) => (
                    <tr key={org.id}>
                      <td><Link to={`/organisations/${org.id}`} className="flex items-center gap-2.5 font-semibold text-[var(--text)] hover:text-[var(--brand-strong)] hover:no-underline"><span className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name="building" className="h-4 w-4" /></span><span><span className="block">{org.name}</span><span className="key-value block text-[10px] font-normal text-[var(--text-3)]">{org.slug}</span></span></Link></td>
                      <td><Badge variant={org.role === 'OWNER' ? 'info' : 'default'}>{organizationRoleLabels[org.role]}</Badge></td>
                      <td>{org.projectCount}</td><td>{org.memberCount}</td><td className="whitespace-nowrap text-[var(--text-2)]">{formatShortDate(org.updatedAt)}</td>
                      <td className="row-actions"><Link className="icon-button" to={`/organisations/${org.id}`} aria-label={`Ouvrir ${org.name}`}><Icon name="chevronRight" className="h-4 w-4" /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </ResourceState>
      </Card>
      <CreateOrganizationModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={(org) => { void refresh(); navigate(`/organisations/${org.id}`); }} />
    </>
  );
}
