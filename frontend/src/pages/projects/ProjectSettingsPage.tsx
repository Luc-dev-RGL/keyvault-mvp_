import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useProject } from '@/components/layout/ProjectLayout';
import { useOrganizations } from '@/context/organization-context';
import { useToast } from '@/context/toast-context';
import { apiRequest } from '@/lib/api';
import { errorMessage, projectCan } from '@/lib/format';
import type { Environment, ProtectionLevel, Project } from '@/lib/types';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { FormField, Select, Textarea, Toggle } from '@/components/ui/form';
import { ConfirmDialog, Modal } from '@/components/ui/overlay';
import { SectionHeading } from '@/components/ui/page-header';

function EnvironmentPolicy({ environment, projectId, disabled, onSaved }: { environment: Environment; projectId: string; disabled: boolean; onSaved: () => Promise<void> }) {
  const { toast } = useToast();
  const [level, setLevel] = useState<ProtectionLevel>(environment.protectionLevel);
  const [duration, setDuration] = useState(String(environment.maxAccessDuration));
  const [approval, setApproval] = useState(environment.requiresApproval);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = level !== environment.protectionLevel || Number(duration) !== environment.maxAccessDuration || approval !== environment.requiresApproval;

  async function save() {
    setBusy(true); setError(null);
    try {
      await apiRequest(`/projects/${projectId}/environments/${environment.id}`, {
        method: 'PATCH', body: { protectionLevel: level, maxAccessDuration: Number(duration), requiresApproval: approval },
      });
      toast(`Politique de ${environment.name} enregistrée.`); await onSaved();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name={environment.name === 'production' ? 'shield' : 'folder'} className="h-[18px] w-[18px]" /></span><div><h3 className="text-sm font-semibold capitalize">{environment.name}</h3><p className="key-value mt-0.5 text-[9.5px] text-[var(--text-3)]">{environment.id}</p></div></div><Badge variant={environment.protectionLevel === 'PROTECTED' ? 'warning' : 'default'}>{environment.protectionLevel === 'PROTECTED' ? 'Protégé' : 'Standard'}</Badge></div>
      {error && <Alert variant="error" className="mb-3">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Niveau de protection" htmlFor={`policy-level-${environment.id}`} hint="La protection renforcée impose les contrôles d’accès de l’environnement."><Select id={`policy-level-${environment.id}`} value={level} disabled={disabled || busy} onChange={(event) => setLevel(event.target.value as ProtectionLevel)}><option value="STANDARD">Standard</option><option value="PROTECTED">Protégé</option></Select></FormField>
        <FormField label="Durée maximale d’accès (heures)" htmlFor={`policy-duration-${environment.id}`} hint="Plafond appliqué aux demandes et aux prolongations."><Input id={`policy-duration-${environment.id}`} type="number" min={1} max={168} step={1} value={duration} disabled={disabled || busy} onChange={(event) => setDuration(event.target.value)} /></FormField>
      </div>
      <div className="mt-4"><Toggle label="Approbation requise" description="Les demandes d’accès doivent être validées avant de créer un grant." checked={approval} disabled={disabled || busy} onChange={(event) => setApproval(event.target.checked)} /></div>
      {!disabled && <div className="mt-4 flex justify-end"><Button size="sm" disabled={!dirty || busy || !duration || Number(duration) < 1 || Number(duration) > 168} onClick={() => void save()}>{busy ? 'Enregistrement…' : 'Enregistrer la politique'}</Button></div>}
    </div>
  );
}

export function ProjectSettingsPage() {
  const { projectId = '' } = useParams();
  const { detail, refreshProject } = useProject();
  const { project, permissions } = detail;
  const { refreshOrganizations } = useOrganizations();
  const { toast } = useToast();
  const navigate = useNavigate();
  const canManage = projectCan(permissions, project.role, 'manage');
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteName, setDeleteName] = useState('');

  async function saveGeneral(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('general'); setFormError(null);
    try {
      const response = await apiRequest<{ project: Project }>(`/projects/${projectId}`, { method: 'PATCH', body: { name: name.trim(), description: description.trim() } });
      setName(response.project.name); setDescription(response.project.description ?? '');
      toast('Projet mis à jour.'); await refreshProject(); await refreshOrganizations();
    } catch (err) { setFormError(errorMessage(err)); }
    finally { setBusy(null); }
  }

  async function archive() {
    setBusy('archive');
    try {
      await apiRequest(`/projects/${projectId}/archive`, { method: 'POST' });
      setArchiveOpen(false); toast('Projet archivé.'); await refreshProject(); await refreshOrganizations();
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }

  async function deleteProject() {
    setBusy('delete');
    try {
      await apiRequest(`/projects/${projectId}`, { method: 'DELETE' });
      toast('Projet supprimé.'); await refreshOrganizations(); navigate('/projets');
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-5">
      {!canManage && <Alert variant="info">Ces paramètres sont en lecture seule. Seuls les gestionnaires peuvent les modifier.</Alert>}
      <Card><SectionHeading title="Informations du projet" description="Nom, description et slug du projet" />
        <div className="p-5">{formError && <Alert variant="error" className="mb-4">{formError}</Alert>}<form key={`${project.id}-${project.updatedAt}`} onSubmit={saveGeneral} className="max-w-2xl space-y-4"><FormField label="Nom du projet" htmlFor="project-name" required><Input id="project-name" required maxLength={100} defaultValue={project.name} disabled={!canManage} onChange={(event) => setName(event.target.value)} /></FormField><FormField label="Description" htmlFor="project-description"><Textarea id="project-description" maxLength={500} defaultValue={project.description ?? ''} disabled={!canManage} onChange={(event) => setDescription(event.target.value)} /></FormField><div><p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-3)]">Slug</p><p className="key-value mt-1 text-xs">{project.slug}</p></div>{canManage && <Button type="submit" disabled={busy === 'general' || !name.trim() || (name.trim() === project.name && description.trim() === (project.description ?? ''))}>{busy === 'general' ? 'Enregistrement…' : 'Enregistrer les modifications'}</Button>}</form></div>
      </Card>
      <Card className="overflow-hidden"><SectionHeading title="Politiques des environnements" description="Protection, durée maximale et approbation des demandes" />
        <div className="divide-y divide-[var(--divider)]">{project.environments.map((environment) => <EnvironmentPolicy key={environment.id} environment={environment} projectId={projectId} disabled={!canManage || !!project.archivedAt || busy !== null} onSaved={async () => { await refreshProject(); }} />)}</div>
      </Card>
      {canManage && <Card className="border-[var(--red-soft)]"><SectionHeading title="Zone sensible" description={project.archivedAt ? 'Ce projet est archivé.' : 'Archivage et suppression du projet'} />
        <div className="space-y-4 p-5">{!project.archivedAt && <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold">Archiver le projet</p><p className="mt-1 text-[11px] text-[var(--text-2)]">Le projet reste consultable, mais aucune nouvelle modification n’est autorisée.</p></div><Button variant="secondary" onClick={() => setArchiveOpen(true)}><Icon name="archive" className="h-4 w-4" />Archiver</Button></div>}<div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--divider)] pt-4"><div><p className="text-xs font-semibold">Supprimer le projet</p><p className="mt-1 text-[11px] text-[var(--text-2)]">Les environnements, secrets et accès associés seront définitivement supprimés.</p></div><Button variant="danger" onClick={() => { setDeleteName(''); setDeleteOpen(true); }}><Icon name="trash" className="h-4 w-4" />Supprimer le projet</Button></div></div>
      </Card>}
      <ConfirmDialog open={archiveOpen} onClose={() => setArchiveOpen(false)} onConfirm={() => void archive()} title="Archiver ce projet ?" description="Les secrets existants resteront disponibles selon les droits en cours, mais le projet ne pourra plus être modifié." confirmLabel="Archiver le projet" busy={busy === 'archive'} />
      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Supprimer définitivement le projet ?" description="Tous les environnements et secrets de ce projet seront supprimés. Cette action est irréversible." size="sm" footer={<><Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={busy === 'delete'}>Annuler</Button><Button variant="danger" onClick={() => void deleteProject()} disabled={busy === 'delete' || deleteName !== project.name}>{busy === 'delete' ? 'Suppression…' : 'Supprimer définitivement'}</Button></>}>
        <FormField label={`Saisissez « ${project.name} » pour confirmer`} htmlFor="delete-project-name" required><Input id="delete-project-name" data-autofocus value={deleteName} onChange={(event) => setDeleteName(event.target.value)} autoComplete="off" /></FormField>
      </Modal>
    </div>
  );
}
