/**
 * Jeu de données fictives — volontairement vide.
 *
 * L'insertion des données sera réalisée une fois l'architecture validée
 * (cf. docs/ROADMAP.md — Lot 8 et README.md, section « État du MVP »).
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  // TODO (après validation de l'architecture) :
  //  - créer un compte de démonstration (mot de passe Argon2id),
  //  - une organisation avec des membres et rôles variés,
  //  - des projets avec environnements et variables chiffrées AES-256-GCM,
  //  - des demandes d'accès et attributions temporaires,
  //  - des événements d'activité et notifications cohérents.
  console.info('Seed : aucune donnée à insérer pour le moment.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
