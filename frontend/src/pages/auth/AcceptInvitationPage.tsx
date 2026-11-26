import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { apiRequest } from '@/lib/api';
import { errorMessage } from '@/lib/format';
import { AuthShell } from '@/components/layout/AuthShell';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icons';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true); setError(null);
    try {
      await apiRequest('/invitations/accept', { method: 'POST', body: { token } });
      navigate('/', { replace: true });
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell>
      <Card>
        <CardHeader><CardTitle>Accepter une invitation</CardTitle><CardDescription>Rejoignez l’organisation qui vous a invité. L’invitation ne donne pas, à elle seule, accès aux secrets.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {!token ? <Alert variant="error">Aucun jeton d’invitation n’est présent dans ce lien. Demandez une nouvelle invitation à un administrateur.</Alert> : error ? <Alert variant="error">{error}</Alert> : <Alert variant="info"><span className="flex items-center gap-2 font-semibold"><Icon name="mail" className="h-4 w-4" />Invitation détectée</span><span className="mt-1 block">Vérifiez qu’elle correspond bien à l’adresse email de votre compte avant de l’accepter.</span></Alert>}
          {token && !loading && (user ? <Button className="w-full" onClick={() => void accept()} disabled={busy}>{busy ? 'Acceptation…' : 'Accepter l’invitation'}</Button> : <Link className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-[#0078d4] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#106ebe] hover:no-underline" to="/connexion" state={{ from: `/invitation?token=${encodeURIComponent(token)}` }}>Se connecter pour accepter</Link>)}
          {loading && <p className="text-center text-xs text-[var(--text-2)]">Vérification de la session…</p>}
        </CardContent>
        <CardFooter className="justify-center text-xs text-[var(--text-2)]"><Link to="/connexion" className="hover:underline">Retour à la connexion</Link></CardFooter>
      </Card>
    </AuthShell>
  );
}
