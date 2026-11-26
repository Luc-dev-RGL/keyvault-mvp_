import { ApiError } from '@/lib/api';
import type { OrganizationRole, ProjectRole } from '@/lib/types';

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

export function formatShortDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Une erreur est survenue. Réessayez.';
}

export const organizationRoleLabels: Record<OrganizationRole, string> = {
  OWNER: 'Propriétaire',
  ADMIN: 'Administrateur',
  MEMBER: 'Membre',
};

export const projectRoleLabels: Record<ProjectRole, string> = {
  MANAGER: 'Gestionnaire',
  DEVELOPER: 'Développeur',
  READER: 'Lecteur',
  OBSERVER: 'Observateur',
};

export const notificationLabels: Record<string, string> = {
  INVITATION_SENT: 'Invitation envoyée',
  INVITATION_ACCEPTED: 'Invitation acceptée',
  ACCESS_REQUEST_SUBMITTED: 'Demande d’accès reçue',
  ACCESS_REQUEST_DECIDED: 'Demande d’accès traitée',
  ACCESS_GRANTED: 'Accès temporaire accordé',
  ACCESS_REVOKED: 'Accès révoqué',
  ACCESS_EXPIRED: 'Accès expiré',
};

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  return hours > 0
    ? `${hours} h ${String(minutes).padStart(2, '0')} min`
    : `${minutes} min ${String(rest).padStart(2, '0')} s`;
}

export function downloadText(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('Copie impossible');
}

/** Vérification UI indicative ; l'API reste l'autorité pour toutes les permissions. */
export function projectCan(
  permissions: string[],
  _role: ProjectRole | undefined,
  action: 'manage' | 'write' | 'export' | 'approve',
): boolean {
  const capability = action === 'approve' ? 'grant' : action === 'manage' ? 'manage' : action;
  return permissions.includes(capability);
}
