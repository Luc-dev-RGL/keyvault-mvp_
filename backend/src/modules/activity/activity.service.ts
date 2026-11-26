import { query } from '../../lib/db.js';
import { iso } from '../../lib/validation.js';
import { HttpError } from '../../middlewares/errors.js';
import { getProjectAccess, requireProjectCapability } from '../../services/authorization.js';
import type { AuthUser } from '../../types/user.js';

interface ActivityRow {
  id: string;
  actor_id: string;
  actor_name: string;
  organization_id: string;
  project_id: string;
  environment_id: string | null;
  action: string;
  target_id: string | null;
  result: 'SUCCESS' | 'DENIED' | 'FAILURE';
  safe_metadata: Record<string, unknown> | null;
  created_at: Date;
}

interface NotificationRow {
  id: string;
  organization_id: string;
  organization_name: string;
  type: string;
  related_entity_id: string | null;
  read_at: Date | null;
  created_at: Date;
}

function activityDto(row: ActivityRow) {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    organizationId: row.organization_id,
    projectId: row.project_id,
    environmentId: row.environment_id,
    action: row.action,
    targetId: row.target_id,
    result: row.result,
    safeMetadata: row.safe_metadata,
    createdAt: iso(row.created_at),
  };
}

function notificationDto(row: NotificationRow) {
  return {
    id: row.id,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    type: row.type,
    relatedEntityId: row.related_entity_id,
    readAt: row.read_at ? iso(row.read_at) : null,
    createdAt: iso(row.created_at),
  };
}

export async function listProjectActivity(
  user: AuthUser,
  projectId: string,
  filters: { q?: string; action?: string; result?: string },
) {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'activity');
  const values: unknown[] = [projectId];
  const conditions = ['al.project_id = $1'];
  if (filters.action) {
    values.push(filters.action);
    conditions.push(`al.action = $${values.length}`);
  }
  if (filters.result) {
    values.push(filters.result);
    conditions.push(`al.result = $${values.length}`);
  }
  if (filters.q) {
    values.push(`%${filters.q.replace(/[\\%_]/g, '\\$&')}%`);
    conditions.push(`(u.name ILIKE $${values.length} ESCAPE '\\' OR al.action ILIKE $${values.length} ESCAPE '\\' OR al.target_id ILIKE $${values.length} ESCAPE '\\')`);
  }
  values.push(500);
  const result = await query<ActivityRow>(
    `SELECT al.id, al.actor_id, u.name AS actor_name, al.organization_id, al.project_id,
            al.environment_id, al.action, al.target_id, al.result, al.safe_metadata, al.created_at
     FROM activity_logs al
     JOIN users u ON u.id = al.actor_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY al.created_at DESC, al.id DESC
     LIMIT $${values.length}`,
    values,
  );
  return { activity: result.rows.map(activityDto) };
}

export async function listMyNotifications(user: AuthUser) {
  const result = await query<NotificationRow>(
    `SELECT n.id, n.organization_id, o.name AS organization_name, n.type,
            n.related_entity_id, n.read_at, n.created_at
     FROM notifications n
     JOIN organizations o ON o.id = n.organization_id
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC, n.id DESC
     LIMIT 200`,
    [user.id],
  );
  const notifications = result.rows.map(notificationDto);
  const unread = await query<{ count: string }>(
    'SELECT count(*) AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
    [user.id],
  );
  return { notifications, unreadCount: Number(unread.rows[0]?.count ?? 0) };
}

export async function markNotificationRead(user: AuthUser, notificationId: string) {
  const result = await query(
    'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2',
    [notificationId, user.id],
  );
  if ((result.rowCount ?? 0) === 0) {
    throw new HttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification introuvable.');
  }
  return { success: true };
}

export async function markAllNotificationsRead(user: AuthUser) {
  const result = await query(
    'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE user_id = $1 AND read_at IS NULL',
    [user.id],
  );
  return { success: true, updated: result.rowCount ?? 0 };
}
