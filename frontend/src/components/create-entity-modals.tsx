import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '@/lib/api';
import { errorMessage } from '@/lib/format';
import type { Organization, Project } from '@/lib/types';
import { useOrganizations } from '@/context/organization-context';
import { useToast } from '@/context/toast-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';
import { FormField, Textarea } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';
import { Icon } from '@/components/icons';

export function CreateOrganizationModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (organization: Organization) => void;
}) {
  const { refreshOrganizations, selectOrganization } = useOrganizations();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await apiRequest<{ organization: Organization }>('/organizations', {
        method: 'POST', body: { name },
      });
      await refreshOrganizations();
      selectOrganization(data.organization.id);
      toast('Organisation créée.');
      setName('');
      onCreated?.(data.organization);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Créer une organisation"
      description="Rassemblez vos projets, leurs membres et leurs accès temporaires."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Annuler</Button>
          <Button type="submit" form="create-organization-form" disabled={busy || !name.trim()}>
            {busy ? 'Création…' : 'Créer l’organisation'}
          </Button>
        </>
      }
    >
      <form id="create-organization-form" onSubmit={submit} className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="Nom de l’organisation" htmlFor="new-org-name" required hint="Le slug sera généré automatiquement à partir de ce nom.">
          <Input id="new-org-name" data-autofocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex. Équipe Produit" />
        </FormField>
        <Alert variant="info">Vous serez propriétaire de cette nouvelle organisation.</Alert>
      </form>
    </Modal>
  );
}

export function CreateProjectModal({
  open,
  onClose,
  organizationId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  organizationId?: string;
  onCreated?: (project: Project) => void;
}) {
  const { organizations, refreshOrganizations, selectOrganization } = useOrganizations();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [selectedOrg, setSelectedOrg] = useState(organizationId ?? '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const manageableOrganizations = organizations.filter((org) => org.role === 'OWNER' || org.role === 'ADMIN');
  const canUseProvidedOrganization = !!organizationId && manageableOrganizations.some((org) => org.id === organizationId);
  const orgId = canUseProvidedOrganization
    ? organizationId ?? ''
    : manageableOrganizations.some((org) => org.id === selectedOrg)
      ? selectedOrg
      : '';

  useEffect(() => {
    if (open) setSelectedOrg(canUseProvidedOrganization ? organizationId ?? '' : '');
  }, [open, canUseProvidedOrganization, organizationId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiRequest<{ project: Project }>(`/organizations/${orgId}/projects`, {
        method: 'POST', body: { name, description: description.trim() || undefined },
      });
      selectOrganization(orgId);
      await refreshOrganizations();
      toast('Projet et environnements créés.');
      setName('');
      setDescription('');
      onCreated?.(data.project);
      onClose();
      navigate(`/projets/${data.project.id}/coffre/${data.project.environments[0]?.id ?? ''}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Créer un projet"
      description="Les environnements development, staging et production sont créés automatiquement."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Annuler</Button>
          <Button type="submit" form="create-project-form" disabled={busy || !name.trim() || !orgId}>
            <Icon name="plus" className="h-4 w-4" />{busy ? 'Création…' : 'Créer le projet'}
          </Button>
        </>
      }
    >
      <form id="create-project-form" onSubmit={submit} className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        {!canUseProvidedOrganization && manageableOrganizations.length > 0 && (
          <FormField label="Organisation" htmlFor="new-project-org" required>
            <select id="new-project-org" className="form-control" value={orgId} onChange={(event) => setSelectedOrg(event.target.value)} required>
              <option value="">Sélectionner…</option>
              {manageableOrganizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
            </select>
          </FormField>
        )}
        <FormField label="Nom du projet" htmlFor="new-project-name" required>
          <Input id="new-project-name" data-autofocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex. API publique" />
        </FormField>
        <FormField label="Description" htmlFor="new-project-description" hint="Optionnelle, visible par les membres du projet.">
          <Textarea id="new-project-description" maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="À quoi sert ce projet ?" />
        </FormField>
        {manageableOrganizations.length === 0 && <Alert variant="warning">Vous devez être propriétaire ou administrateur d’une organisation pour créer un projet.</Alert>}
      </form>
    </Modal>
  );
}
