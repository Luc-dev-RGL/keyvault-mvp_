import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { useProject } from '@/components/layout/ProjectLayout';
import { useToast } from '@/context/toast-context';
import { useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { errorMessage, formatShortDate, initials, projectCan, projectRoleLabels } from '@/lib/format';
import type { OrganizationMember, ProjectMember, ProjectRole } from '@/lib/types';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { FormField, SearchInput, Select } from '@/components/ui/form';
import { ConfirmDialog, Modal } from '@/components/ui/overlay';
import { EmptyState, ErrorState, LoadingState, Table, TableWrap } from '@/components/ui/states';

const roleDescriptions: Record<ProjectRole, string> = {
  MANAGER: 'Gère le projet, les membres, les politiques et les accès.',
  DEVELOPER: 'Consulte les métadonnées, demande des accès temporaires et suit l’activité.',
  READER: 'Consulte les métadonnées, demande des accès temporaires et suit l’activité.',
  OBSERVER: 'Consulte uniquement l’activité du projet.',
};

export function ProjectMembersPage() {
  const { projectId = '' } = useParams();
  const { detail, refreshProject } = useProject();
  const { project, permissions } = detail;
  const { user } = useAuth();
  const { toast } = useToast();
  const membersResource = useResource(() => apiRequest<{ members: ProjectMember[] }>(`/projects/${projectId}/members`));
  const organizationMembers = useResource(() => apiRequest<{ members: OrganizationMember[] }>(`/organizations/${project.organizationId}`));
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedRole, setSelectedRole] = useState<ProjectRole>('DEVELOPER');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ProjectMember | null>(null);
  const canManage = projectCan(permissions, project.role, 'manage');
  const members = membersResource.data?.members ?? [];
  const orgMembers = organizationMembers.data?.members ?? [];
  const existingUserIds = new Set(members.filter((member) => member.status === 'ACTIVE').map((member) => member.userId));
  const availableMembers = orgMembers.filter((member) => member.status === 'ACTIVE' && !existingUserIds.has(member.userId));
  const normalized = query.trim().toLocaleLowerCase('fr');
  const visibleMembers = useMemo(() => members.filter((member) => !normalized || `${member.name} ${member.email}`.toLocaleLowerCase('fr').includes(normalized)), [members, normalized]);

  async function addMember() {
    setBusy('add'); setFormError(null);
    try {
      await apiRequest(`/projects/${projectId}/members`, { method: 'POST', body: { userId: selectedUser, role: selectedRole } });
      setAddOpen(false); setSelectedUser(''); setSelectedRole('DEVELOPER'); toast('Membre ajouté au projet.');
      await Promise.all([membersResource.refresh(), refreshProject()]);
    } catch (err) { setFormError(errorMessage(err)); }
    finally { setBusy(null); }
  }

  async function updateRole(member: ProjectMember, role: ProjectRole) {
    setBusy(member.id);
    try {
      await apiRequest(`/projects/${projectId}/members/${member.id}`, { method: 'PATCH', body: { role } });
      toast('Rôle du projet mis à jour.'); await membersResource.refresh();
    } catch (err) { toast(errorMessage(err), 'error'); await membersResource.refresh(); }
    finally { setBusy(null); }
  }

  async function removeMember() {
    if (!removeTarget) return;
    setBusy('remove');
    try {
      await apiRequest(`/projects/${projectId}/members/${removeTarget.id}`, { method: 'DELETE' });
      setRemoveTarget(null); toast('Membre retiré du projet.'); await Promise.all([membersResource.refresh(), refreshProject()]);
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-bold tracking-[-.015em]">Membres du projet</h2><p className="mt-1 text-xs text-[var(--text-2)]">Attribuez des rôles aux membres de l’organisation. Les permissions effectives restent contrôlées par le backend.</p></div>{canManage && <Button size="sm" onClick={() => { setFormError(null); setAddOpen(true); }} disabled={!!project.archivedAt}><Icon name="plus" className="h-4 w-4" />Ajouter un membre</Button>}</div>
      {!canManage && <Alert variant="info">Vous pouvez consulter les membres, mais seuls les gestionnaires peuvent modifier leurs rôles.</Alert>}
      <Card className="overflow-hidden">
        <div className="filter-bar"><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un membre…" aria-label="Rechercher un membre du projet" /><span className="ml-auto text-[11px] text-[var(--text-3)]">{visibleMembers.length} membre(s)</span></div>
        {membersResource.loading && !membersResource.data ? <LoadingState label="Chargement des membres…" /> : membersResource.error ? <ErrorState message={membersResource.error} onRetry={() => void membersResource.refresh()} /> : visibleMembers.length === 0 ? <EmptyState icon="users" title="Aucun membre dans ce projet" description={canManage ? 'Ajoutez un membre actif de l’organisation.' : 'Aucun membre ne correspond à votre recherche.'} /> : <TableWrap><Table label="Membres du projet"><thead><tr><th>Membre</th><th>Rôle dans le projet</th><th>Statut</th><th>Arrivée</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {visibleMembers.map((member) => <tr key={member.id}><td><div className="flex items-center gap-2.5"><span className="avatar sm">{initials(member.name)}</span><div><p className="font-semibold">{member.name}{member.userId === user?.id && <span className="ml-1 text-[10px] font-normal text-[var(--text-3)]">(vous)</span>}</p><p className="text-[10px] text-[var(--text-2)]">{member.email}</p></div></div></td><td>{canManage && member.status === 'ACTIVE' && member.userId !== user?.id ? <Select className="!min-h-8 !w-40 !text-xs" value={member.role} disabled={busy === member.id} onChange={(event) => void updateRole(member, event.target.value as ProjectRole)} aria-label={`Rôle de ${member.name} dans le projet`}>{Object.entries(projectRoleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select> : <Badge variant={member.role === 'MANAGER' ? 'info' : 'default'}>{projectRoleLabels[member.role]}</Badge>}</td><td><Badge variant={member.status === 'ACTIVE' ? 'success' : 'default'}>{member.status === 'ACTIVE' ? 'Actif' : 'Retiré'}</Badge></td><td className="whitespace-nowrap text-[var(--text-2)]">{formatShortDate(member.joinedAt)}</td><td className="row-actions">{canManage && member.status === 'ACTIVE' && member.userId !== user?.id && <button type="button" className="icon-button danger" onClick={() => setRemoveTarget(member)} aria-label={`Retirer ${member.name} du projet`}><Icon name="trash" className="h-4 w-4" /></button>}</td></tr>)}
        </tbody></Table></TableWrap>}
      </Card>
      <Card><div className="border-b border-[var(--divider)] px-5 py-3.5"><h3 className="text-sm font-semibold">Rôles du projet</h3><p className="mt-0.5 text-xs text-[var(--text-2)]">Repères de rôle ; les permissions renvoyées par l’API prévalent.</p></div><div className="grid gap-px bg-[var(--divider)] sm:grid-cols-2 lg:grid-cols-4">{Object.entries(roleDescriptions).map(([role, description]) => <div key={role} className="bg-[var(--surface-solid)] p-4"><Badge variant={role === 'MANAGER' ? 'info' : 'default'}>{projectRoleLabels[role as ProjectRole]}</Badge><p className="mt-2 text-[11px] leading-5 text-[var(--text-2)]">{description}</p></div>)}</div></Card>
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Ajouter un membre au projet" description="Le bénéficiaire doit être membre actif de l’organisation." size="sm" footer={<><Button variant="secondary" onClick={() => setAddOpen(false)} disabled={busy === 'add'}>Annuler</Button><Button onClick={() => void addMember()} disabled={busy === 'add' || !selectedUser}>{busy === 'add' ? 'Ajout…' : 'Ajouter au projet'}</Button></>}>
        <div className="space-y-4">{formError && <Alert variant="error">{formError}</Alert>}<FormField label="Membre" htmlFor="project-new-member" required><Select id="project-new-member" data-autofocus value={selectedUser} onChange={(event) => setSelectedUser(event.target.value)}><option value="">Sélectionner…</option>{availableMembers.map((member) => <option key={member.userId} value={member.userId}>{member.name} — {member.email}</option>)}</Select></FormField><FormField label="Rôle" htmlFor="project-new-role"><Select id="project-new-role" value={selectedRole} onChange={(event) => setSelectedRole(event.target.value as ProjectRole)}>{Object.entries(projectRoleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></FormField>{availableMembers.length === 0 && !organizationMembers.loading && <Alert variant="info">Tous les membres actifs de l’organisation sont déjà dans ce projet.</Alert>}</div>
      </Modal>
      <ConfirmDialog open={!!removeTarget} onClose={() => setRemoveTarget(null)} onConfirm={() => void removeMember()} title="Retirer ce membre du projet ?" description={`${removeTarget?.name ?? ''} perdra son rôle de projet. Ses accès temporaires pour ce projet seront révoqués automatiquement.`} confirmLabel="Retirer du projet" danger busy={busy === 'remove'} />
    </div>
  );
}
