import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Accepter une invitation</CardTitle>
          <CardDescription>
            L’invitation confère un rôle dans une organisation — jamais d’accès aux secrets à elle
            seule.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Badge variant="planned">Lot 3 — à venir</Badge>
          {token ? (
            <Alert variant="info">
              Jeton d’invitation détecté :{' '}
              <span className="block break-all font-mono text-xs">{token.slice(0, 16)}…</span>
              L’acceptation (vérification de maîtrise de l’email, usage unique, validité 7 jours)
              sera implémentée au Lot 3 — Collaboration.
            </Alert>
          ) : (
            <Alert variant="error">Aucun jeton d’invitation fourni dans le lien.</Alert>
          )}
          <Link
            to="/connexion"
            className="block text-center text-sm font-medium text-violet-600 hover:underline dark:text-violet-400"
          >
            Retour à la connexion
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
