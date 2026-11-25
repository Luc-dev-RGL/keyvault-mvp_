import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="text-center">
        <p className="font-mono text-6xl font-bold text-violet-600 dark:text-violet-400">404</p>
        <h1 className="mt-4 text-xl font-semibold">Page introuvable</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          La page demandée n’existe pas ou a été déplacée.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/">
            <Button>Retour au tableau de bord</Button>
          </Link>
          <Link to="/connexion">
            <Button variant="secondary">Connexion</Button>
          </Link>
        </div>
      </div>
    </main>
  );
}
