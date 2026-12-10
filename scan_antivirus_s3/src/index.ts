import { lisLaConfiguration } from './configuration.ts';
import { bucketS3, clientS3 } from './bucketS3.ts';
import { scanneAvecClamd } from './clamd.ts';
import { scanneLesBuckets } from './scanneLesBuckets.ts';
import { alerteSiNecessaire, codeDeSortie, resumeDuRapport } from './alerte.ts';

const journal = {
  info: (message: string) => console.log(message),
  erreur: (message: string) => console.error(message),
};

const principal = async () => {
  const configuration = lisLaConfiguration(process.env);

  if (!configuration.urlWebhookAlerte)
    journal.info('ALERT_WEBHOOK_URL non définie : aucune alerte ne sera envoyée.');

  const rapport = await scanneLesBuckets({
    buckets: configuration.buckets.map((b) => bucketS3(b.nom, clientS3(b))),
    scanne: scanneAvecClamd({ cheminSocket: configuration.cheminSocketClamd }),
    journal,
  });

  journal.info(resumeDuRapport(rapport));
  await alerteSiNecessaire(rapport, {
    urlWebhook: configuration.urlWebhookAlerte,
    fetch,
  });

  return codeDeSortie(rapport);
};

principal().then(
  (code) => process.exit(code),
  (erreur: unknown) => {
    console.error(erreur instanceof Error ? erreur.message : erreur);
    process.exit(2);
  }
);
