import { Link } from 'react-router-dom';
import { AuthShell } from '@/components/layout/AuthShell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icon } from '@/components/icons';

export function NotFoundPage() {
  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name="search" className="h-6 w-6" /></div>
          <CardTitle>Page introuvable</CardTitle>
          <CardDescription>Cette page n’existe pas ou vous n’avez pas accès à cette ressource.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="key-value mb-5 text-4xl font-bold text-[var(--brand)]">404</p>
          <Link to="/" className="inline-flex min-h-9 items-center gap-2 rounded-md bg-[#0078d4] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#106ebe] hover:no-underline"><Icon name="home" className="h-4 w-4" />Retour au tableau de bord</Link>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
