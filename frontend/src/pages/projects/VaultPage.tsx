import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useProject } from '@/components/layout/ProjectLayout';
import { useToast } from '@/context/toast-context';
import { useNow, useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { copyText, downloadText, errorMessage, formatDate, projectCan } from '@/lib/format';
import type { Secret, SecretClassification } from '@/lib/types';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Checkbox, FormField, SearchInput, Select, Textarea } from '@/components/ui/form';
import { ConfirmDialog, Modal } from '@/components/ui/overlay';
import { EmptyState, ResourceState, Table, TableWrap } from '@/components/ui/states';

interface ImportPreview { entries: { key: string; conflict: boolean }[]; total: number; conflicts: number }
interface ExportResponse { content: string; filename: string; count: number }
interface RevealedSecret { id: string; value: string; expiresAt: number }

const ENV_IMPORT_MAX_BYTES = 100 * 1024;

const classificationLabels: Record<SecretClassification, string> = {
  CONFIDENTIAL: 'Confidentiel', INTERNAL: 'Interne',
};

export function VaultPage() {
  const { envId = '' } = useParams();
  const { detail, refreshProject } = useProject();
  const { project, permissions } = detail;
  const { toast } = useToast();
  const environment = project.environments.find((item) => item.id === envId)!;
  const loader = useCallback(
    () => apiRequest<{ secrets: Secret[] }>(`/projects/${project.id}/environments/${envId}/secrets`),
    [project.id, envId],
  );
  const { data, loading, error, refresh, setData } = useResource<{ secrets: Secret[] }>(loader);
  const now = useNow(250);
  const [query, setQuery] = useState('');
  const [classification, setClassification] = useState<'ALL' | SecretClassification>('ALL');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Secret | null>(null);
  const [formKey, setFormKey] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formClassification, setFormClassification] = useState<SecretClassification>('CONFIDENTIAL');
  const [showFormValue, setShowFormValue] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Secret | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [revealed, setRevealed] = useState<RevealedSecret | null>(null);
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importStep, setImportStep] = useState<'input' | 'preview'>('input');
  const [importContent, setImportContent] = useState('');
  const [importFilename, setImportFilename] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);

  const secrets = data?.secrets ?? [];
  const canWrite = projectCan(permissions, project.role, 'write');
  const canExport = projectCan(permissions, project.role, 'export') || secrets.some((secret) => secret.permissions.export);
  const visibleSecrets = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr');
    return secrets.filter((secret) =>
      (classification === 'ALL' || secret.classification === classification) &&
      (!normalized || secret.key.toLocaleLowerCase('fr').includes(normalized)),
    ).sort((a, b) => a.key.localeCompare(b.key, 'fr'));
  }, [secrets, query, classification]);
  const allVisibleSelected = visibleSecrets.length > 0 && visibleSecrets.every((secret) => selected.has(secret.id));
  const selectedSecrets = secrets.filter((secret) => selected.has(secret.id));

  useEffect(() => { void refresh(); }, [envId, refresh]);
  useEffect(() => {
    setSelected(new Set()); setQuery(''); setClassification('ALL'); setRevealed(null); setAddOpen(false); setEditing(null);
  }, [envId]);
  useEffect(() => {
    if (revealed && now >= revealed.expiresAt) setRevealed(null);
  }, [now, revealed]);

  if (!environment) {
    return project.environments[0] ? <Navigate to={`/projets/${project.id}/coffre/${project.environments[0].id}`} replace /> : <Alert variant="error">Ce projet ne possède aucun environnement.</Alert>;
  }

  function closeSecretForm() {
    setAddOpen(false); setEditing(null); setFormKey(''); setFormValue(''); setFormError(null); setShowFormValue(false);
  }

  function openCreate() {
    setEditing(null); setFormKey(''); setFormValue(''); setFormClassification('CONFIDENTIAL'); setFormError(null); setShowFormValue(false); setAddOpen(true);
  }

  function openEdit(secret: Secret) {
    setEditing(secret); setAddOpen(false); setFormKey(secret.key); setFormValue(''); setFormClassification(secret.classification); setFormError(null); setShowFormValue(false);
  }

  async function saveSecret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormBusy(true); setFormError(null);
    try {
      if (editing) {
        await apiRequest(`/secrets/${editing.id}`, {
          method: 'PATCH',
          body: { key: formKey.trim(), ...(formValue ? { value: formValue } : {}), classification: formClassification },
        });
        toast('Secret mis à jour.');
      } else {
        await apiRequest(`/projects/${project.id}/environments/${environment.id}/secrets`, {
          method: 'POST', body: { key: formKey.trim(), value: formValue, classification: formClassification },
        });
        toast('Secret créé et chiffré.');
      }
      if (revealed?.id === editing?.id) setRevealed(null);
      closeSecretForm(); await refresh(); await refreshProject();
    } catch (err) { setFormError(errorMessage(err)); }
    finally { setFormBusy(false); }
  }

  async function deleteSecret() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/secrets/${deleteTarget.id}`, { method: 'DELETE' });
      setData((current) => current ? { ...current, secrets: current.secrets.filter((secret) => secret.id !== deleteTarget.id) } : current);
      setSelected((current) => { const next = new Set(current); next.delete(deleteTarget.id); return next; });
      if (revealed?.id === deleteTarget.id) setRevealed(null);
      setDeleteTarget(null); toast('Secret supprimé.'); await refreshProject();
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setDeleteBusy(false); }
  }

  async function revealSecret(secret: Secret) {
    if (!secret.permissions.read) return;
    if (revealed?.id === secret.id) { setRevealed(null); return; }
    setRevealingId(secret.id);
    try {
      const response = await apiRequest<{ value: string }>(`/secrets/${secret.id}/value`);
      setRevealed({ id: secret.id, value: response.value, expiresAt: Date.now() + 15000 });
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setRevealingId(null); }
  }

  async function copySecret(secret: Secret, assignment: boolean) {
    if (!secret.permissions.read) return;
    try {
      const value = revealed?.id === secret.id && now < revealed.expiresAt
        ? revealed.value
        : (await apiRequest<{ value: string }>(`/secrets/${secret.id}/value`)).value;
      await copyText(assignment ? `${secret.key}=${value}` : value);
      toast(assignment ? 'Expression CLE=VALEUR copiée.' : 'Valeur copiée.');
    } catch (err) { toast(errorMessage(err), 'error'); }
  }

  function toggleSelection(id: string) {
    setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  function toggleAllVisible() {
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleSecrets.forEach((secret) => next.delete(secret.id));
      else visibleSecrets.forEach((secret) => next.add(secret.id));
      return next;
    });
  }

  async function readEnvFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    if (file.size > ENV_IMPORT_MAX_BYTES) { setImportError('Le fichier ne doit pas dépasser 100 Ko.'); return; }
    try {
      const content = await file.text();
      if (!content.trim()) { setImportError('Ce fichier est vide.'); return; }
      setImportContent(content); setImportFilename(file.name); setPreview(null); setOverwrite(false); setImportStep('input');
    } catch { setImportError('Lecture du fichier impossible.'); }
  }

  async function previewImport() {
    setImportBusy(true); setImportError(null);
    try {
      const response = await apiRequest<ImportPreview>(`/environments/${environment.id}/secrets/import:preview`, { method: 'POST', body: { content: importContent } });
      setPreview(response); setImportStep('preview');
    } catch (err) { setImportError(errorMessage(err)); }
    finally { setImportBusy(false); }
  }

  async function confirmImport() {
    setImportBusy(true); setImportError(null);
    try {
      const response = await apiRequest<{ created: number; updated: number }>(`/environments/${environment.id}/secrets/import`, { method: 'POST', body: { content: importContent, overwrite } });
      toast(`Import terminé : ${response.created} création(s), ${response.updated} mise(s) à jour.`);
      setImportOpen(false); setImportContent(''); setImportFilename(''); setPreview(null); setOverwrite(false); setImportStep('input');
      await refresh(); await refreshProject();
    } catch (err) { setImportError(errorMessage(err)); }
    finally { setImportBusy(false); }
  }

  async function exportSecrets() {
    setExportBusy(true);
    try {
      const response = await apiRequest<ExportResponse>(`/environments/${environment.id}/export`, {
        method: 'POST', body: selected.size > 0 ? { secretIds: [...selected] } : {},
      });
      downloadText(response.content, response.filename);
      setExportOpen(false); toast(`${response.count} secret(s) exporté(s) dans ${response.filename}.`);
      await refreshProject();
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setExportBusy(false); }
  }

  const remaining = revealed ? Math.max(0, Math.ceil((revealed.expiresAt - now) / 1000)) : 0;
  const hasExportSelection = selectedSecrets.length > 0 && selectedSecrets.every((secret) => secret.permissions.export);
  const canExportAll = secrets.length > 0 && secrets.every((secret) => secret.permissions.export);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-lg font-bold tracking-[-.015em]">Coffre de secrets</h2><p className="mt-1 text-xs text-[var(--text-2)]">Variables chiffrées AES-256-GCM, isolées par environnement.</p></div>
        <div className="flex flex-wrap gap-2">
          {canWrite && <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}><Icon name="upload" className="h-4 w-4" />Importer .env</Button>}
          {canExport && <Button variant="secondary" size="sm" onClick={() => setExportOpen(true)} disabled={secrets.length === 0 || secrets.length > 100 || (selected.size > 0 ? selected.size > 100 || !hasExportSelection : !canExportAll)} title={secrets.length > 100 && selected.size === 0 ? 'Sélectionnez au plus 100 secrets exportables' : selected.size > 100 ? 'Un export est limité à 100 secrets' : selected.size > 0 && !hasExportSelection ? 'Tous les secrets sélectionnés doivent être exportables' : selected.size === 0 && !canExportAll ? 'Sélectionnez uniquement des secrets exportables' : undefined}><Icon name="download" className="h-4 w-4" />Exporter</Button>}
          {canWrite && <Button size="sm" onClick={openCreate}><Icon name="plus" className="h-4 w-4" />Nouveau secret</Button>}
        </div>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Environnements du projet">
        {project.environments.map((item) => (
          <Link key={item.id} to={`/projets/${project.id}/coffre/${item.id}`} className={`flex min-w-44 flex-none items-center gap-2.5 rounded-lg border px-3 py-2.5 hover:no-underline ${item.id === environment.id ? 'border-[var(--brand)] bg-[var(--brand-tint)] text-[var(--brand-strong)]' : 'border-[var(--stroke)] bg-[var(--surface-solid)] text-[var(--text-2)]'}`} aria-current={item.id === environment.id ? 'page' : undefined}>
            <Icon name={item.name === 'production' ? 'shield' : item.name === 'staging' ? 'database' : 'folder'} className="h-4 w-4" />
            <span className="flex-1"><span className="block text-xs font-semibold capitalize">{item.name}</span><span className="mt-0.5 block text-[9.5px] text-[var(--text-3)]">{item.protectionLevel === 'PROTECTED' ? 'Protégé' : 'Standard'} · {item.maxAccessDuration} h max{ item.requiresApproval ? ' · approbation' : ''}</span></span>
          </Link>
        ))}
      </nav>

      <Alert variant="info"><strong>Stockage local :</strong> aucune valeur de secret n’est écrite dans localStorage ou sessionStorage. Une valeur révélée est automatiquement masquée après 15 secondes.</Alert>

      <Card className="overflow-hidden">
        <div className="filter-bar">
          <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une variable…" aria-label="Rechercher un secret" />
          <Select value={classification} onChange={(event) => setClassification(event.target.value as 'ALL' | SecretClassification)} aria-label="Filtrer par classification"><option value="ALL">Toutes les classifications</option><option value="CONFIDENTIAL">Confidentiel</option><option value="INTERNAL">Interne</option></Select>
          {selected.size > 0 && <Badge variant="info">{selected.size} sélectionné(s)</Badge>}
          <span className="ml-auto text-[11px] text-[var(--text-3)]">{visibleSecrets.length} variable{visibleSecrets.length > 1 ? 's' : ''}</span>
        </div>
        <ResourceState
          loading={loading}
          error={error}
          empty={secrets.length === 0}
          onRetry={() => void refresh()}
          emptyContent={<EmptyState icon="key" title="Aucun secret dans cet environnement" description={canWrite ? 'Ajoutez une variable ou importez un fichier .env.' : 'Aucune variable ne vous est accessible dans cet environnement.'} action={canWrite ? <Button size="sm" onClick={openCreate}><Icon name="plus" className="h-4 w-4" />Ajouter un secret</Button> : undefined} />}
        >
          {visibleSecrets.length === 0 ? <EmptyState icon="search" title="Aucune variable trouvée" description="Modifiez votre recherche ou le filtre de classification." /> : (
            <TableWrap>
              <Table label={`Secrets de l’environnement ${environment.name}`}>
                <thead><tr><th className="!w-10"><input type="checkbox" className="h-3.5 w-3.5 accent-[#0078d4]" checked={allVisibleSelected} onChange={toggleAllVisible} aria-label="Sélectionner toutes les variables visibles" /></th><th>Variable</th><th>Classification</th><th>Valeur</th><th>Dernière modification</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {visibleSecrets.map((secret) => {
                    const isRevealed = revealed?.id === secret.id && remaining > 0;
                    return (
                      <tr key={secret.id} className={selected.has(secret.id) ? 'bg-[var(--brand-tint)]' : ''}>
                        <td><input type="checkbox" className="h-3.5 w-3.5 accent-[#0078d4]" checked={selected.has(secret.id)} onChange={() => toggleSelection(secret.id)} aria-label={`Sélectionner ${secret.key}`} /></td>
                        <td><span className="key-value font-semibold text-[var(--text)]">{secret.key}</span></td>
                        <td><Badge variant={secret.classification === 'CONFIDENTIAL' ? 'warning' : 'default'}>{classificationLabels[secret.classification]}</Badge></td>
                        <td className="min-w-52">
                          {isRevealed && revealed ? (
                            <div className="flex items-center gap-2"><input className="form-control key-value !min-h-8 !py-1 !text-[11px]" type="text" readOnly value={revealed.value} aria-label={`Valeur révélée de ${secret.key}`} /><Badge variant={remaining <= 5 ? 'danger' : 'info'}>{remaining} s</Badge><button type="button" className="icon-button h-7 w-7" onClick={() => setRevealed(null)} aria-label="Masquer immédiatement"><Icon name="eyeOff" className="h-3.5 w-3.5" /></button></div>
                          ) : <button type="button" className="key-value secret-dots disabled:cursor-not-allowed" disabled={!secret.permissions.read} onClick={() => void revealSecret(secret)} aria-label={secret.permissions.read ? `Révéler ${secret.key} pendant 15 secondes` : `Lecture de ${secret.key} non autorisée`}>••••••••••••</button>}
                        </td>
                        <td className="whitespace-nowrap"><span className="block text-[11px] text-[var(--text-2)]">{formatDate(secret.updatedAt)}</span><span className="block text-[10px] text-[var(--text-3)]">{secret.updatedBy?.name ?? 'Créateur'}</span></td>
                        <td className="row-actions">
                          {secret.permissions.read && <><button type="button" className="icon-button" disabled={revealingId === secret.id} onClick={() => void revealSecret(secret)} aria-label={isRevealed ? `Masquer ${secret.key}` : `Révéler ${secret.key}`} title="Révéler 15 secondes"><Icon name={isRevealed ? 'eyeOff' : 'eye'} className="h-4 w-4" /></button><button type="button" className="icon-button" onClick={() => void copySecret(secret, false)} aria-label={`Copier la valeur de ${secret.key}`} title="Copier la valeur"><Icon name="copy" className="h-4 w-4" /></button><button type="button" className="icon-button" onClick={() => void copySecret(secret, true)} aria-label={`Copier ${secret.key}=valeur`} title="Copier CLE=VALEUR"><span className="key-value text-[10px] font-bold">K=V</span></button></>}
                          {secret.permissions.write && <button type="button" className="icon-button" onClick={() => openEdit(secret)} aria-label={`Modifier ${secret.key}`} title="Modifier"><Icon name="edit" className="h-4 w-4" /></button>}
                          {secret.permissions.write && <button type="button" className="icon-button danger" onClick={() => setDeleteTarget(secret)} aria-label={`Supprimer ${secret.key}`} title="Supprimer"><Icon name="trash" className="h-4 w-4" /></button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </ResourceState>
      </Card>

      <Modal open={addOpen || !!editing} onClose={closeSecretForm} title={editing ? 'Modifier le secret' : 'Nouveau secret'} description={`Environnement ${environment.name} · la valeur sera chiffrée côté serveur.`} footer={<><Button variant="secondary" onClick={closeSecretForm} disabled={formBusy}>Annuler</Button><Button type="submit" form="secret-form" disabled={formBusy || !formKey.trim() || (!editing && !formValue)}>{formBusy ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer le secret'}</Button></>}>
        <form id="secret-form" onSubmit={saveSecret} className="space-y-4" noValidate>
          {formError && <Alert variant="error">{formError}</Alert>}
          <FormField label="Nom de la variable" htmlFor="secret-key" required hint="Lettres, chiffres et underscores. Ex. DATABASE_URL"><Input id="secret-key" data-autofocus className="key-value" required pattern="^[A-Za-z_][A-Za-z0-9_]*$" maxLength={200} autoComplete="off" spellCheck={false} value={formKey} onChange={(event) => setFormKey(event.target.value)} placeholder="DATABASE_URL" /></FormField>
          <FormField label={editing ? 'Nouvelle valeur (optionnel)' : 'Valeur'} htmlFor="secret-value" required={!editing} hint={editing ? 'Laissez vide pour conserver la valeur actuelle.' : 'La valeur ne sera plus affichée après validation.'}>
            <div className="relative"><Input id="secret-value" className="key-value pr-10" type={showFormValue ? 'text' : 'password'} required={!editing} autoComplete="new-password" spellCheck={false} value={formValue} onChange={(event) => setFormValue(event.target.value)} placeholder={editing ? 'Nouvelle valeur…' : 'Valeur sensible'} /><button type="button" className="icon-button absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2" onClick={() => setShowFormValue((value) => !value)} aria-label={showFormValue ? 'Masquer la valeur saisie' : 'Afficher la valeur saisie'}><Icon name={showFormValue ? 'eyeOff' : 'eye'} className="h-4 w-4" /></button></div>
          </FormField>
          <FormField label="Classification" htmlFor="secret-classification"><Select id="secret-classification" value={formClassification} onChange={(event) => setFormClassification(event.target.value as SecretClassification)}><option value="CONFIDENTIAL">Confidentiel</option><option value="INTERNAL">Interne</option></Select></FormField>
        </form>
      </Modal>
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void deleteSecret()} title="Supprimer ce secret ?" description={`La variable ${deleteTarget?.key ?? ''} et sa valeur chiffrée seront définitivement supprimées.`} confirmLabel="Supprimer le secret" danger busy={deleteBusy} />

      <Modal open={importOpen} onClose={() => { if (!importBusy) { setImportOpen(false); setImportError(null); } }} title="Importer un fichier .env" description="Prévisualisez les variables et les conflits avant toute écriture." size="lg" footer={importStep === 'input' ? <><Button variant="secondary" onClick={() => setImportOpen(false)} disabled={importBusy}>Annuler</Button><Button onClick={() => void previewImport()} disabled={importBusy || !importContent.trim()}>{importBusy ? 'Analyse…' : 'Prévisualiser'}</Button></> : <><Button variant="secondary" onClick={() => { setImportStep('input'); setImportError(null); }} disabled={importBusy}>Retour</Button><Button onClick={() => void confirmImport()} disabled={importBusy || (!!preview?.conflicts && !overwrite)}>{importBusy ? 'Import…' : 'Confirmer l’import'}</Button></>}>
        <div className="space-y-4">
          {importError && <Alert variant="error">{importError}</Alert>}
          {importStep === 'input' ? <>
            <FormField label="Fichier .env" htmlFor="env-file" hint="Uniquement des lignes CLE=VALEUR. Taille maximale : 100 Ko."><Input id="env-file" type="file" accept=".env,text/plain,application/octet-stream" onChange={(event) => void readEnvFile(event.target.files?.[0])} /></FormField>
            <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]"><span className="h-px flex-1 bg-[var(--divider)]" />ou coller le contenu<span className="h-px flex-1 bg-[var(--divider)]" /></div>
            <FormField label="Contenu du fichier" htmlFor="env-content"><Textarea id="env-content" className="key-value min-h-44 !text-xs" value={importContent} onChange={(event) => { setImportContent(event.target.value); setImportFilename(''); }} placeholder={'DATABASE_URL=postgres://…\nAPI_KEY=…'} spellCheck={false} /></FormField>
          </> : preview && <>
            <div className="grid grid-cols-3 gap-2">{[{ label: 'Variables', value: preview.total }, { label: 'Nouvelles', value: preview.total - preview.conflicts }, { label: 'Conflits', value: preview.conflicts }].map((item) => <div key={item.label} className="rounded-lg border border-[var(--stroke)] bg-[var(--surface-2)] p-3"><p className="text-xl font-bold">{item.value}</p><p className="text-[10px] text-[var(--text-2)]">{item.label}</p></div>)}</div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-[var(--stroke)]"><Table label="Aperçu de l’import"><thead><tr><th>Variable</th><th>État</th></tr></thead><tbody>{preview.entries.map((entry) => <tr key={entry.key}><td className="key-value font-semibold">{entry.key}</td><td><Badge variant={entry.conflict ? 'warning' : 'success'}>{entry.conflict ? 'Existe déjà' : 'Nouvelle'}</Badge></td></tr>)}</tbody></Table></div>
            {preview.conflicts > 0 && <Checkbox label="Remplacer les variables existantes" description="Sans cette option, les entrées en conflit seront conservées." checked={overwrite} onChange={(event) => setOverwrite(event.target.checked)} />}
            <Alert variant={overwrite || preview.conflicts === 0 ? 'info' : 'warning'}>{importFilename ? `Fichier : ${importFilename}. ` : ''}{overwrite ? 'Les valeurs existantes seront remplacées après confirmation.' : preview.conflicts > 0 ? 'Confirmez l’écrasement ou revenez en arrière pour annuler l’import.' : 'Aucun conflit détecté. Vous pouvez confirmer l’import.'}</Alert>
          </>}
        </div>
      </Modal>
      <ConfirmDialog open={exportOpen} onClose={() => setExportOpen(false)} onConfirm={() => void exportSecrets()} title="Confirmer l’export" description={selected.size > 0 ? `${selected.size} secret(s) sélectionné(s) seront exportés en clair.` : `Tous les secrets de l’environnement ${environment.name} seront exportés en clair.`} confirmLabel="Télécharger le fichier" busy={exportBusy}>
        <Alert variant="warning">Le fichier téléchargé contient des valeurs sensibles en clair. Conservez-le dans un emplacement sûr et ne le partagez pas.</Alert>
      </ConfirmDialog>
    </div>
  );
}
