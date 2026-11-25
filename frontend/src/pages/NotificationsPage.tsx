import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function NotificationsPage() {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <Badge variant="planned">Lot 8 — à venir</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Centre de notifications internes</CardTitle>
          <CardDescription>
            Invitations, demandes d’accès et décisions d’approbation — avec marquage comme lu.
          </CardDescription>
        </CardHeader>
        <CardContent className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Le centre de notifications sera implémenté au Lot 8 — Finalisation. Aucune notification
          sensible ne contiendra de valeur de secret.
        </CardContent>
      </Card>
    </section>
  );
}
