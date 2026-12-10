import type { Readable } from 'node:stream';
import type { Scanneur } from './clamd.ts';

export type Bucket = {
  nom: string;
  listeLesCles: () => AsyncIterable<string>;
  lis: (cle: string) => Promise<Readable>;
};

export type Journal = {
  info: (message: string) => void;
  erreur: (message: string) => void;
};

export type ObjetInfecte = { bucket: string; cle: string; signature: string };
export type ErreurDeScan = { bucket: string; cle?: string; message: string };

export type Rapport = {
  nombreObjetsScannes: number;
  infectes: ObjetInfecte[];
  erreurs: ErreurDeScan[];
};

const messageDe = (erreur: unknown) =>
  erreur instanceof Error ? erreur.message : String(erreur);

export const scanneLesBuckets = async ({
  buckets,
  scanne,
  journal,
}: {
  buckets: Bucket[];
  scanne: Scanneur;
  journal: Journal;
}): Promise<Rapport> => {
  const rapport: Rapport = { nombreObjetsScannes: 0, infectes: [], erreurs: [] };

  const enErreur = (erreur: ErreurDeScan) => {
    const chemin = erreur.cle ? `${erreur.bucket}/${erreur.cle}` : erreur.bucket;
    journal.erreur(`[ERREUR] ${chemin} : ${erreur.message}`);
    rapport.erreurs.push(erreur);
  };

  for (const bucket of buckets) {
    journal.info(`Scan du bucket ${bucket.nom}…`);
    try {
      for await (const cle of bucket.listeLesCles()) {
        rapport.nombreObjetsScannes += 1;
        try {
          const resultat = await scanne(await bucket.lis(cle));
          if (resultat.statut === 'INFECTE') {
            journal.erreur(`[INFECTÉ] ${bucket.nom}/${cle} : ${resultat.signature}`);
            rapport.infectes.push({ bucket: bucket.nom, cle, signature: resultat.signature });
          } else if (resultat.statut === 'ERREUR') {
            enErreur({ bucket: bucket.nom, cle, message: resultat.message });
          }
        } catch (erreur) {
          enErreur({ bucket: bucket.nom, cle, message: messageDe(erreur) });
        }
      }
    } catch (erreur) {
      enErreur({ bucket: bucket.nom, message: messageDe(erreur) });
    }
  }

  return rapport;
};
