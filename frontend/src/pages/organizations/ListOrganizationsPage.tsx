import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

export function ListOrganizationsPage() {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Organisations</h1>
        <Badge variant="planned">Lot 3 — à venir</Badge>
      </div>
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          La gestion des organisations (création, sélection, renommage, invitations, membres et
          rôles, transfert de propriété) sera implémentée au Lot 3 — Collaboration.
        </CardContent>
      </Card>
    </section>
  );
}
