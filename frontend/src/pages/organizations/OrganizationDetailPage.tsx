import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { useOrganizations } from '@/context/organization-context';
import { useToast } from '@/context/toast-context';
import { useResource } from '@/hooks/use-resource';
import { apiRequest, ApiError } from '@/lib/api';
import { copyText, errorMessage, formatShortDate, initials, organizationRoleLabels, projectRoleLabels } from '@/lib/format';
import type { Invitation, OrganizationDetail, OrganizationMember, OrganizationRole, Project } from '@/lib/types';
import { CreateProjectModal } from '@/components/create-entity-modals';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { FormField, SearchInput, Select } from '@/components/ui/form';
import { ConfirmDialog, Modal } from '@/components/ui/overlay';
import { EmptyState, ErrorState, LoadingState, Table, TableWrap } from '@/components/ui/states';
import { PageHeader, SectionHeading } from '@/components/ui/page-header';

interface OrganizationData { detail: OrganizationDetail; projects: Project[] }
type Tab = 'overview' | 'members' | 'invitations' | 'settings';
interface InvitationResponse { invitation: Invitation; devInvitationUrl?: string }

const statusVariant = (status: string) =>
  status === 'ACTIVE' || status === 'PENDING' ? 'success' : status === 'EXPIRED' ? 'warning' : 'default';

function invitationLink(invitation: Invitation): string | null {
  return invitation.devInvitationUrl ?? null;
}

export function OrganizationDetailPage() {
  const { orgId = '' } = useParams();
  return <OrganizationDetailContent key={orgId} />;
}

function OrganizationDetailContent() {
  const { orgId = '' } = useParams();
  const { user } = useAuth();
  const { refreshOrganizations, selectOrganization } = useOrganizations();
  const { toast } = useToast();
  const navigate = useNavigate();
  const loader = useCallback(async (): Promise<OrganizationData> => {
    const [detail, projects] = await Promise.all([
      apiRequest<OrganizationDetail>(`/organizations/${orgId}`),
      apiRequest<{ projects: Project[] }>(`/organizations/${orgId}/projects`),
    ]);
    return { detail, projects: projects.projects };
  }, [orgId]);
  const { data, loading, error, refresh, setData } = useResource<OrganizationData>(loader);
  const [tab, setTab] = useState<Tab>('overview');
  const [query, setQuery] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrganizationRole>('MEMBER');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<OrganizationMember | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteName, setDeleteName] = useState('');
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [name, setName] = useState('');
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferUserId, setTransferUserId] = useState('');

  const members = data?.detail.members ?? [];
  const invitations = data?.detail.invitations ?? [];
  const projects = data?.projects ?? [];
  const normalizedQuery = query.trim().toLocaleLowerCase('fr');
  const filteredMembers = useMemo(() => members.filter((member) => !normalizedQuery || `${member.name} ${member.email}`.toLocaleLowerCase('fr').includes(normalizedQuery)), [members, normalizedQuery]);
  const filteredInvitations = useMemo(() => invitations.filter((invitation) => !normalizedQuery || invitation.email.toLocaleLowerCase('fr').includes(normalizedQuery)), [invitations, normalizedQuery]);

  if (loading && !data) return <Card><LoadingState label="Chargement de l’organisation…" /></Card>;
  if (error || !data) return <Card><ErrorState message={error ?? 'Organisation introuvable.'} onRetry={() => void refresh()} /></Card>;

  const organization = data.detail.organization;
  const canManage = organization.role === 'OWNER' || organization.role === 'ADMIN';
  const isOwner = organization.role === 'OWNER';

  function showError(err: unknown) {
    toast(errorMessage(err), 'error');
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('invite'); setInviteError(null);
    try {
      const response = await apiRequest<InvitationResponse>(`/organizations/${orgId}/invitations`, {
        method: 'POST', body: { email: inviteEmail.trim(), proposedRole: inviteRole },
      });
      const normalized: Invitation = {
        ...response.invitation,
        devInvitationUrl: response.invitation.devInvitationUrl ?? response.devInvitationUrl,
      };
      setData((current) => current ? {
        ...current,
        detail: { ...current.detail, invitations: [normalized, ...current.detail.invitations] },
      } : current);
      setInviteOpen(false); setInviteEmail(''); setInviteRole('MEMBER');
      toast('Invitation créée.');
    } catch (err) {
      if (err instanceof ApiError) setInviteError(err.message);
      else setInviteError('Invitation impossible.');
    } finally { setBusy(null); }
  }

  async function updateMemberRole(member: OrganizationMember, role: OrganizationRole) {
    setBusy(member.id);
    try {
      await apiRequest(`/organizations/${orgId}/members/${member.id}`, { method: 'PATCH', body: { role } });
      setData((current) => current ? {
        ...current,
        detail: { ...current.detail, members: current.detail.members.map((item) => item.id === member.id ? { ...item, role } : item) },
      } : current);
      toast('Rôle mis à jour.');
    } catch (err) { showError(err); await refresh(); }
    finally { setBusy(null); }
  }

  async function removeMember() {
    if (!memberToRemove) return;
    setBusy('remove-member');
    try {
      await apiRequest(`/organizations/${orgId}/members/${memberToRemove.id}`, { method: 'DELETE' });
      setData((current) => current ? {
        ...current,
        detail: { ...current.detail, members: current.detail.members.filter((member) => member.id !== memberToRemove.id) },
      } : current);
      setMemberToRemove(null); toast('Membre retiré de l’organisation.');
    } catch (err) { showError(err); }
    finally { setBusy(null); }
  }

  async function invitationAction(id: string, action: 'renew' | 'delete') {
    setBusy(id);
    try {
      if (action === 'renew') {
        await apiRequest(`/organizations/${orgId}/invitations/${id}/renew`, { method: 'POST' });
        toast('Invitation renouvelée.');
      } else {
        await apiRequest(`/organizations/${orgId}/invitations/${id}`, { method: 'DELETE' });
        toast('Invitation révoquée.');
      }
      await refresh();
    } catch (err) { showError(err); }
    finally { setBusy(null); }
  }

  async function copyInvitation(invitation: Invitation) {
    const link = invitationLink(invitation);
    if (!link) return;
    try { await copyText(link); toast('Lien d’invitation copié.'); }
    catch (err) { showError(err); }
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('rename'); setFormError(null);
    try {
      const response = await apiRequest<{ organization: OrganizationDetail['organization'] }>(`/organizations/${orgId}`, { method: 'PATCH', body: { name } });
      setData((current) => current ? { ...current, detail: { ...current.detail, organization: response.organization } } : current);
      await refreshOrganizations(); toast('Organisation renommée.');
    } catch (err) { setFormError(errorMessage(err)); }
    finally { setBusy(null); }
  }

  async function transferOwnership() {
    if (!transferUserId) return;
    setBusy('transfer');
    try {
      await apiRequest(`/organizations/${orgId}/transfer-ownership`, { method: 'POST', body: { userId: transferUserId } });
      setTransferOpen(false); setTransferUserId(''); toast('Propriété transférée.');
      await refresh(); await refreshOrganizations();
    } catch (err) { showError(err); }
    finally { setBusy(null); }
  }

  async function deleteOrganization() {
    setBusy('delete');
    try {
      await apiRequest(`/organizations/${orgId}`, { method: 'DELETE' });
      await refreshOrganizations(); toast('Organisation supprimée.'); navigate('/');
    } catch (err) { showError(err); }
    finally { setBusy(null); }
  }

  const tabs: { id: Tab; label: string; icon: 'grid' | 'users' | 'mail' | 'settings' }[] = [
    { id: 'overview', label: 'Vue d’ensemble', icon: 'grid' },
    { id: 'members', label: `Membres (${members.length})`, icon: 'users' },
    { id: 'invitations', label: `Invitations (${invitations.length})`, icon: 'mail' },
    { id: 'settings', label: 'Paramètres', icon: 'settings' },
  ];

  return (
    <>
      <PageHeader
        title={organization.name}
        eyebrow="Organisation"
        description={`${members.length} membre${members.length > 1 ? 's' : ''} · ${projects.length} projet${projects.length > 1 ? 's' : ''} · Votre rôle : ${organizationRoleLabels[organization.role]}`}
        actions={
          <>
            {canManage && <Button variant="secondary" onClick={() => setInviteOpen(true)}><Icon name="mail" className="h-4 w-4" />Inviter</Button>}
            {canManage && <Button onClick={() => setCreateProjectOpen(true)}><Icon name="plus" className="h-4 w-4" />Nouveau projet</Button>}
          </>
        }
      />
      <div className="tabs mb-5 rounded-t-lg border-x border-t border-[var(--stroke)] bg-[var(--surface-solid)]" role="tablist" aria-label="Sections de l’organisation">
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" id={`org-tab-${item.id}`} aria-selected={tab === item.id} aria-controls={`org-panel-${item.id}`} className={`tab${tab === item.id ? ' active' : ''}`} onClick={() => { setTab(item.id); setQuery(''); }}>
            <Icon name={item.icon} className="h-4 w-4" />{item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div id="org-panel-overview" role="tabpanel" aria-labelledby="org-tab-overview" className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {[{ label: 'Membres actifs', value: members.filter((member) => member.status === 'ACTIVE').length, icon: 'users' as const }, { label: 'Projets actifs', value: projects.filter((project) => !project.archivedAt).length, icon: 'folder' as const }, { label: 'Invitations en attente', value: invitations.filter((invitation) => invitation.status === 'PENDING').length, icon: 'mail' as const }].map((stat) => (
              <Card key={stat.label} className="flex items-center gap-3 p-4"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name={stat.icon} className="h-5 w-5" /></span><div><p className="text-2xl font-bold leading-6">{stat.value}</p><p className="text-[11px] text-[var(--text-2)]">{stat.label}</p></div></Card>
            ))}
          </div>
          <Card className="overflow-hidden">
            <SectionHeading title="Projets de l’organisation" description="Les projets que vous êtes autorisé à consulter" action={canManage ? <Button size="sm" variant="secondary" onClick={() => setCreateProjectOpen(true)}><Icon name="plus" className="h-3.5 w-3.5" />Projet</Button> : undefined} />
            {projects.length === 0 ? <EmptyState icon="folder" title="Aucun projet" description={canManage ? 'Créez un premier projet avec ses trois environnements.' : 'Aucun projet ne vous est encore accessible.'} action={canManage ? <Button size="sm" onClick={() => setCreateProjectOpen(true)}>Créer un projet</Button> : undefined} /> : (
              <TableWrap><Table label="Projets de l’organisation"><thead><tr><th>Projet</th><th>Rôle</th><th>Secrets</th><th>Membres</th><th>Mise à jour</th><th /></tr></thead><tbody>
                {projects.map((project) => <tr key={project.id}><td><Link to={`/projets/${project.id}`} className="flex items-center gap-2 font-semibold hover:no-underline"><Icon name="folder" className="h-4 w-4 text-[var(--brand-strong)]" /><span>{project.name}{project.archivedAt && <Badge className="ml-2">Archivé</Badge>}</span></Link></td><td>{projectRoleLabels[project.role]}</td><td>{project.secretCount}</td><td>{project.memberCount}</td><td className="whitespace-nowrap text-[var(--text-2)]">{formatShortDate(project.updatedAt)}</td><td className="row-actions"><Link className="icon-button" to={`/projets/${project.id}`} aria-label={`Ouvrir ${project.name}`}><Icon name="chevronRight" className="h-4 w-4" /></Link></td></tr>)}
              </tbody></Table></TableWrap>
            )}
          </Card>
          <Card className="overflow-hidden"><SectionHeading title="Membres" description="Les personnes ayant accès à cette organisation" action={<button type="button" className="text-[11px] font-semibold text-[var(--brand-strong)] hover:underline" onClick={() => setTab('members')}>Gérer les membres</button>} /><div className="flex flex-wrap gap-3 p-4">{members.filter((member) => member.status === 'ACTIVE').slice(0, 8).map((member) => <div key={member.id} className="flex items-center gap-2 rounded-lg border border-[var(--stroke)] px-3 py-2"><span className="avatar sm">{initials(member.name)}</span><div><p className="text-xs font-semibold">{member.name}</p><p className="text-[10px] text-[var(--text-3)]">{organizationRoleLabels[member.role]}</p></div></div>)}</div></Card>
        </div>
      )}

      {tab === 'members' && (
        <div id="org-panel-members" role="tabpanel" aria-labelledby="org-tab-members" className="space-y-4">
          {canManage && <Alert variant="info">Les rôles d’organisation encadrent l’équipe. Ils ne donnent pas, à eux seuls, accès aux secrets d’un projet.</Alert>}
          <Card className="overflow-hidden">
            <div className="filter-bar"><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un membre…" aria-label="Rechercher un membre" /><span className="ml-auto text-[11px] text-[var(--text-3)]">{filteredMembers.length} membre(s)</span></div>
            {filteredMembers.length === 0 ? <EmptyState icon="users" title="Aucun membre trouvé" description="Les membres actifs de l’organisation apparaîtront ici." /> : <TableWrap><Table label="Membres de l’organisation"><thead><tr><th>Membre</th><th>Rôle</th><th>Statut</th><th>Arrivée</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
              {filteredMembers.map((member) => (
                <tr key={member.id}>
                  <td><div className="flex items-center gap-2.5"><span className="avatar sm">{initials(member.name)}</span><div><p className="font-semibold">{member.name}{member.userId === user?.id && <span className="ml-1.5 text-[10px] font-normal text-[var(--text-3)]">(vous)</span>}</p><p className="text-[10px] text-[var(--text-2)]">{member.email}</p></div></div></td>
                  <td>{canManage && member.role !== 'OWNER' && member.status === 'ACTIVE' ? <Select value={member.role} disabled={busy === member.id} onChange={(event) => void updateMemberRole(member, event.target.value as OrganizationRole)} aria-label={`Rôle de ${member.name}`} className="!min-h-8 !w-36 !text-xs"><option value="MEMBER">Membre</option><option value="ADMIN">Administrateur</option></Select> : <Badge variant={member.role === 'OWNER' ? 'info' : 'default'}>{organizationRoleLabels[member.role]}</Badge>}</td>
                  <td><Badge variant={statusVariant(member.status)}>{member.status === 'ACTIVE' ? 'Actif' : 'Retiré'}</Badge></td><td className="whitespace-nowrap text-[var(--text-2)]">{formatShortDate(member.joinedAt)}</td>
                  <td className="row-actions">{canManage && member.role !== 'OWNER' && member.status === 'ACTIVE' && <button type="button" className="icon-button danger" onClick={() => setMemberToRemove(member)} aria-label={`Retirer ${member.name}`}><Icon name="trash" className="h-4 w-4" /></button>}</td>
                </tr>
              ))}
            </tbody></Table></TableWrap>}
          </Card>
        </div>
      )}

      {tab === 'invitations' && (
        <div id="org-panel-invitations" role="tabpanel" aria-labelledby="org-tab-invitations" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-[var(--text-2)]">Les liens copiables ne sont affichés que si l’API locale les fournit.</p>{canManage && <Button size="sm" onClick={() => setInviteOpen(true)}><Icon name="plus" className="h-4 w-4" />Inviter une personne</Button>}</div>
          <Card className="overflow-hidden">
            <div className="filter-bar"><SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une invitation…" aria-label="Rechercher une invitation" /></div>
            {filteredInvitations.length === 0 ? <EmptyState icon="mail" title="Aucune invitation" description={canManage ? 'Invitez un membre par email avec un rôle défini.' : 'Aucune invitation à afficher.'} action={canManage ? <Button size="sm" onClick={() => setInviteOpen(true)}>Créer une invitation</Button> : undefined} /> : <TableWrap><Table label="Invitations"><thead><tr><th>Email</th><th>Rôle proposé</th><th>Statut</th><th>Expiration</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
              {filteredInvitations.map((invitation) => (
                <tr key={invitation.id}>
                  <td><div className="flex items-center gap-2"><Icon name="mail" className="h-4 w-4 text-[var(--text-3)]" /><span className="font-medium">{invitation.email}</span></div></td><td>{organizationRoleLabels[invitation.proposedRole]}</td><td><Badge variant={statusVariant(invitation.status)}>{invitation.status === 'PENDING' ? 'En attente' : invitation.status === 'ACCEPTED' ? 'Acceptée' : invitation.status === 'REVOKED' ? 'Révoquée' : 'Expirée'}</Badge></td><td className="whitespace-nowrap text-[var(--text-2)]">{formatShortDate(invitation.expiresAt)}</td>
                  <td className="row-actions">{canManage && invitation.status === 'PENDING' && <>{invitationLink(invitation) && <button type="button" className="icon-button" disabled={busy === invitation.id} onClick={() => void copyInvitation(invitation)} aria-label={`Copier le lien pour ${invitation.email}`} title="Copier le lien (développement)"><Icon name="copy" className="h-4 w-4" /></button>}<button type="button" className="icon-button" disabled={busy === invitation.id} onClick={() => void invitationAction(invitation.id, 'renew')} aria-label={`Renouveler l’invitation de ${invitation.email}`} title="Renouveler"><Icon name="refresh" className="h-4 w-4" /></button><button type="button" className="icon-button danger" disabled={busy === invitation.id} onClick={() => void invitationAction(invitation.id, 'delete')} aria-label={`Révoquer l’invitation de ${invitation.email}`}><Icon name="trash" className="h-4 w-4" /></button></>}</td>
                </tr>
              ))}
            </tbody></Table></TableWrap>}
          </Card>
        </div>
      )}

      {tab === 'settings' && (
        <div id="org-panel-settings" role="tabpanel" aria-labelledby="org-tab-settings" className="space-y-5">
          {!isOwner && <Alert variant="info">Le renommage, le transfert et la suppression sont réservés au propriétaire de l’organisation.</Alert>}
          <Card><SectionHeading title="Informations générales" description="Nom et identifiant de l’organisation" />
            <div className="p-5">
              {formError && <Alert variant="error" className="mb-4">{formError}</Alert>}
              <form onSubmit={rename} className="max-w-xl space-y-4">
                <FormField label="Nom de l’organisation" htmlFor="org-name" required><Input id="org-name" required maxLength={100} key={organization.name} defaultValue={organization.name} onChange={(event) => setName(event.target.value)} disabled={!isOwner} /></FormField>
                <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-3)]">Slug</p><p className="key-value mt-1 text-xs">{organization.slug}</p></div>
                {isOwner && <Button type="submit" disabled={busy === 'rename' || !name.trim() || name.trim() === organization.name}>{busy === 'rename' ? 'Enregistrement…' : 'Enregistrer les modifications'}</Button>}
              </form>
            </div>
          </Card>
          <Card><SectionHeading title="Propriété" description="Le transfert doit être effectué avant le retrait du propriétaire." />
            <div className="flex flex-wrap items-center justify-between gap-3 p-5"><div className="flex items-center gap-3"><span className="avatar">{initials(members.find((member) => member.role === 'OWNER')?.name ?? organization.name)}</span><div><p className="text-xs font-semibold">Propriétaire actuel</p><p className="mt-0.5 text-[11px] text-[var(--text-2)]">{members.find((member) => member.role === 'OWNER')?.name ?? organization.ownerId}</p></div></div>{isOwner && <Button variant="secondary" onClick={() => setTransferOpen(true)}><Icon name="users" className="h-4 w-4" />Transférer la propriété</Button>}</div>
          </Card>
          {isOwner && <Card className="border-[var(--red-soft)]"><SectionHeading title="Zone sensible" description="La suppression de l’organisation est définitive." /><div className="flex flex-wrap items-center justify-between gap-3 p-5"><div><p className="text-xs font-semibold">Supprimer cette organisation</p><p className="mt-1 text-[11px] text-[var(--text-2)]">Les projets, invitations et secrets associés seront supprimés.</p></div><Button variant="danger" onClick={() => { setDeleteName(''); setDeleteOpen(true); }}><Icon name="trash" className="h-4 w-4" />Supprimer l’organisation</Button></div></Card>}
        </div>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Inviter un membre" description="L’invitation ne confère aucun accès direct aux secrets." size="sm" footer={<><Button variant="secondary" onClick={() => setInviteOpen(false)} disabled={busy === 'invite'}>Annuler</Button><Button type="submit" form="invite-form" disabled={busy === 'invite' || !inviteEmail.trim()}>{busy === 'invite' ? 'Envoi…' : 'Envoyer l’invitation'}</Button></>}>
        <form id="invite-form" onSubmit={invite} className="space-y-4" noValidate>{inviteError && <Alert variant="error">{inviteError}</Alert>}<FormField label="Adresse email" htmlFor="invite-email" required><Input id="invite-email" data-autofocus type="email" autoComplete="off" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="membre@exemple.fr" /></FormField><FormField label="Rôle proposé" htmlFor="invite-role" hint="Le rôle pourra être modifié par un administrateur."><Select id="invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as OrganizationRole)}><option value="MEMBER">Membre</option><option value="ADMIN">Administrateur</option></Select></FormField></form>
      </Modal>
      <ConfirmDialog open={!!memberToRemove} onClose={() => setMemberToRemove(null)} onConfirm={() => void removeMember()} title="Retirer ce membre ?" description={`${memberToRemove?.name ?? ''} perdra son accès à cette organisation.`} confirmLabel="Retirer le membre" danger busy={busy === 'remove-member'} />
      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Transférer la propriété" description="Cette action change le propriétaire de l’organisation. Vous deviendrez administrateur." size="sm" footer={<><Button variant="secondary" onClick={() => setTransferOpen(false)} disabled={busy === 'transfer'}>Annuler</Button><Button disabled={!transferUserId || busy === 'transfer'} onClick={() => void transferOwnership()}>{busy === 'transfer' ? 'Transfert…' : 'Transférer'}</Button></>}>
        <FormField label="Nouveau propriétaire" htmlFor="transfer-user" required hint="Choisissez un membre actif de l’organisation."><Select id="transfer-user" data-autofocus value={transferUserId} onChange={(event) => setTransferUserId(event.target.value)}><option value="">Sélectionner…</option>{members.filter((member) => member.status === 'ACTIVE' && member.userId !== user?.id).map((member) => <option key={member.id} value={member.userId}>{member.name} — {member.email}</option>)}</Select></FormField>
      </Modal>
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={() => void deleteOrganization()} title="Supprimer définitivement l’organisation ?" description="Tous ses projets et secrets seront supprimés. Cette action est irréversible." confirmLabel="Supprimer définitivement" danger busy={busy === 'delete'}>
        <FormField label={`Saisissez « ${organization.name} » pour confirmer`} htmlFor="delete-org-name" required><Input id="delete-org-name" data-autofocus value={deleteName} onChange={(event) => setDeleteName(event.target.value)} autoComplete="off" /></FormField>
        <Button className="mt-3 w-full" variant="danger" disabled={deleteName !== organization.name || busy === 'delete'} onClick={() => void deleteOrganization()}>{busy === 'delete' ? 'Suppression…' : 'Supprimer définitivement'}</Button>
      </ConfirmDialog>
      <CreateProjectModal open={createProjectOpen} onClose={() => setCreateProjectOpen(false)} organizationId={orgId} onCreated={() => { void refresh(); selectOrganization(orgId); }} />
    </>
  );
}
