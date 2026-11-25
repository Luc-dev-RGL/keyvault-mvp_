import { useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const plannedAreas = [
  {
    title: 'Coffre',
    description: 'Variables masquées par environnement, import .env avec prévisualisation, révélation temporisée (15 s), copie et export contrôlés.',
    lot: 'Lots 5 & 6',
  },
  {
    title: 'Environnements',
    description: 'development, staging, production — protection, durée maximale d’accès, exigence d’approbation.',
    lot: 'Lot 4',
  },
  {
    title: 'Membres du projet',
    description: 'Affectations et rôles : gestionnaire, développeur, lecteur, observateur.',
    lot: 'Lot 4',
  },
  {
    title: 'Accès temporaires',
    description: 'Partage direct, demandes, approbations atomiques, expiration et révocation.',
    lot: 'Lot 7',
  },
  {
    title: 'Activité',
    description: 'Journal d’activité simple du projet et centre de notifications.',
    lot: 'Lot 8',
  },
];

export function ProjectDetailPage() {
  const { projectId } = useParams();

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Projet</h1>
        <span className="font-mono text-xs text-slate-400">{projectId}</span>
        <Badge variant="planned">Lots 4 à 8 — à venir</Badge>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {plannedAreas.map((area) => (
          <Card key={area.title}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{area.title}</CardTitle>
                <Badge variant="planned">{area.lot}</Badge>
              </div>
              <CardDescription>{area.description}</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              Écran en attente d’implémentation — aucune donnée affichée.
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
