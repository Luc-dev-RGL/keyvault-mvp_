import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '@/lib/api';
import { ApiError } from '@/lib/api';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface ForgotResponse {
  message: string;
  devResetUrl?: string;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<ForgotResponse>('/auth/password/forgot', {
        method: 'POST',
        body: { email },
      });
      setDone(true);
      setDevResetUrl(data.devResetUrl ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Requête impossible.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Mot de passe oublié</CardTitle>
          <CardDescription>
            Réponse générique : aucune indication ne permet de savoir si un compte existe.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {done ? (
            <div className="space-y-4">
              <Alert variant="success">
                Si un compte existe pour cet email, un lien de réinitialisation à usage unique a été
                généré (validité : 1 heure).
              </Alert>
              {devResetUrl && (
                <Alert variant="info">
                  <span className="block font-medium">Aperçu développement local :</span>
                  <Link
                    to={devResetUrl}
                    className="mt-1 block break-all font-mono text-xs underline"
                  >
                    {devResetUrl}
                  </Link>
                </Alert>
              )}
              <Link
                to="/connexion"
                className="block text-center text-sm font-medium text-violet-600 hover:underline dark:text-violet-400"
              >
                Retour à la connexion
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error && <Alert variant="error">{error}</Alert>}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Envoi…' : 'Générer un lien de réinitialisation'}
              </Button>
            </form>
          )}
        </CardContent>
        <CardFooter className="text-sm text-slate-500 dark:text-slate-400">
          <Link to="/connexion" className="hover:text-violet-600 dark:hover:text-violet-400">
            Retour à la connexion
          </Link>
        </CardFooter>
      </Card>
    </main>
  );
}
