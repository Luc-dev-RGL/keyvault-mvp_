import { useCallback, useMemo, useState } from 'react';
import { useToast } from '@/context/toast-context';
import { useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { errorMessage, formatDate, notificationLabels } from '@/lib/format';
import type { Notification } from '@/lib/types';
import { Icon, type IconName } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PageHeader, SectionHeading } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';

function notificationIcon(type: string): IconName {
  if (type.includes('INVITATION')) return 'mail';
  if (type.includes('REVOKED') || type.includes('EXPIRED')) return 'ban';
  if (type.includes('REQUEST')) return 'send';
  return 'bell';
}

export function NotificationsPage() {
  const { toast } = useToast();
  const loader = useCallback(() => apiRequest<{ notifications: Notification[]; unreadCount: number }>('/me/notifications'), []);
  const { data, loading, error, refresh } = useResource(loader);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [busy, setBusy] = useState<string | null>(null);
  const notifications = data?.notifications ?? [];
  const visible = useMemo(() => filter === 'ALL' ? notifications : notifications.filter((notification) => !notification.readAt), [notifications, filter]);

  async function markRead(id: string) {
    setBusy(id);
    try {
      await apiRequest(`/me/notifications/${id}/read`, { method: 'POST' }); await refresh();
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }
  async function markAll() {
    setBusy('all');
    try {
      await apiRequest('/me/notifications/read-all', { method: 'POST' }); toast('Toutes les notifications sont marquées comme lues.'); await refresh();
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setBusy(null); }
  }

  return (
    <>
      <PageHeader title="Notifications" description="Invitations, demandes d’accès et décisions concernant votre espace." actions={<Button variant="secondary" onClick={() => void markAll()} disabled={!data?.unreadCount || busy === 'all'}><Icon name="check" className="h-4 w-4" />{busy === 'all' ? 'Traitement…' : 'Tout marquer comme lu'}</Button>} />
      <Card className="overflow-hidden">
        <SectionHeading title="Centre de notifications" description={data ? `${data.unreadCount} notification(s) non lue(s)` : undefined} action={<div className="flex rounded-lg border border-[var(--stroke)] bg-[var(--surface-3)] p-0.5"><button type="button" className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${filter === 'ALL' ? 'bg-[var(--surface-solid)] text-[var(--brand-strong)] shadow-sm' : 'text-[var(--text-2)]'}`} onClick={() => setFilter('ALL')}>Toutes</button><button type="button" className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${filter === 'UNREAD' ? 'bg-[var(--surface-solid)] text-[var(--brand-strong)] shadow-sm' : 'text-[var(--text-2)]'}`} onClick={() => setFilter('UNREAD')}>Non lues{!!data?.unreadCount && ` (${data.unreadCount})`}</button></div>} />
        {loading && !data ? <LoadingState label="Chargement des notifications…" /> : error ? <ErrorState message={error} onRetry={() => void refresh()} /> : visible.length === 0 ? <EmptyState icon="bell" title={filter === 'UNREAD' ? 'Aucune notification non lue' : 'Aucune notification'} description={filter === 'UNREAD' ? 'Vous avez traité toutes vos notifications.' : 'Les nouvelles notifications de votre organisation apparaîtront ici.'} /> : (
          <ul className="divide-y divide-[var(--divider)]">
            {visible.map((notification) => (
              <li key={notification.id} className={`flex items-start gap-3 px-4 py-4 sm:px-5 ${!notification.readAt ? 'bg-[var(--brand-tint)]' : ''}`}>
                <span className={`mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-lg ${!notification.readAt ? 'bg-[var(--brand-soft)] text-[var(--brand-strong)]' : 'bg-[var(--surface-3)] text-[var(--text-2)]'}`}><Icon name={notificationIcon(notification.type)} className="h-[18px] w-[18px]" /></span>
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-xs font-semibold">{notificationLabels[notification.type] ?? 'Nouvelle notification'}</h3>{!notification.readAt && <Badge variant="info">Non lue</Badge>}</div><p className="mt-1 text-xs text-[var(--text-2)]">{notification.organizationName}</p><div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--text-3)]"><span>{formatDate(notification.createdAt)}</span>{notification.relatedEntityId && <span className="key-value" title={notification.relatedEntityId}>Réf. {notification.relatedEntityId.slice(0, 8)}…</span>}{notification.readAt && <span>Lue le {formatDate(notification.readAt)}</span>}</div></div>
                {!notification.readAt && <Button variant="ghost" size="sm" disabled={busy === notification.id} onClick={() => void markRead(notification.id)}><Icon name="check" className="h-3.5 w-3.5" />Marquer comme lu</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
