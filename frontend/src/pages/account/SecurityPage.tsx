import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest, ApiError } from '@/lib/api';
import type { SessionInfo } from '@/lib/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FieldError, Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';

const dateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

export function SecurityPage() {
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const data = await apiRequest<{ sessions: SessionInfo[] }>('/auth/sessions');
      setSessions(data.sessions);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccess(null);
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      const data = await apiRequest<{ message: string }>('/auth/password/change', {
        method: 'POST',
        body: { currentPassword, newPassword, confirmPassword },
      });
      setSuccess(data.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadSessions();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.fields ?? {});
      } else {
        setError('Changement de mot de passe impossible.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function revokeSession(id: string) {
    try {
      await apiRequest(`/auth/sessions/${id}`, { method: 'DELETE' });
      await loadSessions();
    } catch {
      // La liste est rechargée ; une session déjà révoquée disparaît.
      await loadSessions();
    }
  }

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Sécurité</h1>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Changer de mot de passe</CardTitle>
          <CardDescription>
            Après le changement, toutes les autres sessions actives sont révoquées.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
            {success && <Alert variant="success">{success}</Alert>}
            {error && <Alert variant="error">{error}</Alert>}
            <div className="space-y-1.5">
              <Label htmlFor="currentPassword">Mot de passe actuel</Label>
              <Input
                id="currentPassword"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <FieldError message={fieldErrors['currentPassword'] ?? null} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">Nouveau mot de passe</Label>
              <Input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <FieldError message={fieldErrors['newPassword'] ?? null} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirmation</Label>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <FieldError message={fieldErrors['confirmPassword'] ?? null} />
            </div>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Application…' : 'Changer le mot de passe'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Sessions actives</CardTitle>
          <CardDescription>
            Chaque connexion crée une nouvelle session opaque, révocable à tout moment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sessions === null ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Aucune session active.</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {sessions.map((session) => (
                <li key={session.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 text-sm">
                    <p className="font-mono text-xs text-slate-400">{session.id}</p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Créée le {dateFormatter.format(new Date(session.createdAt))} · expire le{' '}
                      {dateFormatter.format(new Date(session.expiresAt))}
                    </p>
                  </div>
                  <Button variant="danger" size="sm" onClick={() => void revokeSession(session.id)}>
                    Révoquer
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
