import { useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function OrganizationDetailPage() {
  const { orgId } = useParams();

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Organisation</h1>
        <span className="font-mono text-xs text-slate-400">{orgId}</span>
        <Badge variant="planned">Lot 3 — à venir</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Vue d’ensemble</CardTitle>
          <CardDescription>
            Projets autorisés, membres et invitations, paramètres — affichés selon vos
            autorisations.
          </CardDescription>
        </CardHeader>
        <CardContent className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Les données de l’organisation seront disponibles après le Lot 3 — Collaboration
          (organisations, invitations, membres et rôles).
        </CardContent>
      </Card>
    </section>
  );
}
