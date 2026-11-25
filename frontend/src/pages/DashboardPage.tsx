import { Link } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const upcoming = [
  {
    title: 'Organisations',
    description: 'Créer une organisation, inviter des membres, gérer les rôles prédéfinis.',
    lot: 'Lot 3',
    href: '/organisations',
  },
  {
    title: 'Projets',
    description: 'Projets et environnements isolés : development, staging, production.',
    lot: 'Lot 4',
    href: '/projets',
  },
  {
    title: 'Coffre chiffré',
    description: 'Variables chiffrées AES-256-GCM, import .env, révélation et copie contrôlées.',
    lot: 'Lots 5 & 6',
    href: '/projets',
  },
  {
    title: 'Accès temporaires',
    description: 'Demandes, approbations atomiques, expiration et révocation immédiate.',
    lot: 'Lot 7',
    href: '/notifications',
  },
];

const delivered = [
  { title: 'Fondations', description: 'Backend Node.js, frontend React, PostgreSQL local, SQL pur (driver pg, scripts SQL).', lot: 'Lot 1' },
  {
    title: 'Identité',
    description: 'Inscription, connexion, Argon2id, sessions httpOnly, CORS/CSRF, profil et sessions.',
    lot: 'Lot 2',
  },
];

export function DashboardPage() {
  const { user } = useAuth();

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Bonjour, {user?.name}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Centralisez vos variables de projet et contrôlez qui peut les récupérer, dans quel
          environnement et pendant combien de temps.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>État du MVP</CardTitle>
          <CardDescription>
            Aucune fonctionnalité reportée n’est affichée comme opérationnelle.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2">
              <Badge variant="success">Livré</Badge>
            </div>
            {delivered.map((item) => (
              <div key={item.title}>
                <p className="text-sm font-medium">
                  {item.title} <span className="font-mono text-xs text-slate-500">({item.lot})</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
              </div>
            ))}
          </div>
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
            <div className="flex items-center gap-2">
              <Badge variant="planned">À venir</Badge>
            </div>
            {upcoming.map((item) => (
              <div key={item.title}>
                <p className="text-sm font-medium">
                  {item.title}{' '}
                  <span className="font-mono text-xs text-slate-500">({item.lot})</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {upcoming.map((item) => (
          <Card key={item.title} className="transition-shadow hover:shadow-md">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{item.title}</CardTitle>
                <Badge variant="planned">{item.lot}</Badge>
              </div>
              <CardDescription>{item.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                to={item.href}
                className="text-sm font-medium text-violet-600 hover:underline dark:text-violet-400"
              >
                Ouvrir l’espace →
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
