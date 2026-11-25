import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

export function ListProjectsPage() {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Projets</h1>
        <Badge variant="planned">Lot 4 — à venir</Badge>
      </div>
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Les projets accessibles (création transactionnelle avec les trois environnements,
          recherche, archivage) seront implémentés au Lot 4 — Projets et environnements.
        </CardContent>
      </Card>
    </section>
  );
}
