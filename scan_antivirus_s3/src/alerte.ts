import type { Rapport } from './scanneLesBuckets.ts';

const aDesProblemes = ({ infectes, erreurs }: Rapport) =>
  infectes.length > 0 || erreurs.length > 0;

export const resumeDuRapport = (rapport: Rapport): string => {
  const { nombreObjetsScannes, infectes, erreurs } = rapport;
  const entete =
    `Scan antivirus S3 : ${nombreObjetsScannes} objets scannés, ` +
    (infectes.length ? `${infectes.length} fichier(s) infecté(s)` : 'aucun fichier infecté') +
    ', ' +
    (erreurs.length ? `${erreurs.length} erreur(s)` : 'aucune erreur') +
    '.';

  const lignes = [entete];
  if (infectes.length) {
    lignes.push('', 'Fichiers infectés :');
    infectes.forEach(({ bucket, cle, signature }) =>
      lignes.push(`- ${bucket}/${cle} : ${signature}`)
    );
  }
  if (erreurs.length) {
    lignes.push('', 'Erreurs :');
    erreurs.forEach(({ bucket, cle, message }) =>
      lignes.push(`- ${cle ? `${bucket}/${cle}` : bucket} : ${message}`)
    );
  }
  return lignes.join('\n');
};

export const codeDeSortie = (rapport: Rapport): number =>
  aDesProblemes(rapport) ? 1 : 0;

// Format `{ text }` compris par les webhooks entrants Mattermost et Slack.
export const alerteSiNecessaire = async (
  rapport: Rapport,
  { urlWebhook, fetch }: { urlWebhook?: string; fetch: typeof globalThis.fetch }
): Promise<void> => {
  if (!urlWebhook || !aDesProblemes(rapport)) return;

  const reponse = await fetch(urlWebhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `:rotating_light: ${resumeDuRapport(rapport)}` }),
  });
  if (!reponse.ok)
    throw new Error(`L'envoi de l'alerte a échoué (HTTP ${reponse.status})`);
};
