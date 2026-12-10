import { connect } from 'node:net';
import type { Readable } from 'node:stream';

export type ResultatScan =
  | { statut: 'SAIN' }
  | { statut: 'INFECTE'; signature: string }
  | { statut: 'ERREUR'; message: string };

export type Scanneur = (flux: Readable) => Promise<ResultatScan>;

type ConfigurationClamd = {
  cheminSocket: string;
  tailleMorceau?: number;
};

const TAILLE_MORCEAU_PAR_DEFAUT = 64 * 1024;

const interpreteReponse = (reponse: string): ResultatScan => {
  if (reponse === 'stream: OK') return { statut: 'SAIN' };

  const infection = /^stream: (.+) FOUND$/.exec(reponse);
  if (infection) return { statut: 'INFECTE', signature: infection[1]! };

  return { statut: 'ERREUR', message: reponse };
};

const prefixeParSaTaille = (morceau: Buffer): Buffer => {
  const taille = Buffer.alloc(4);
  taille.writeUInt32BE(morceau.length);
  return Buffer.concat([taille, morceau]);
};

// Protocole INSTREAM : https://docs.clamav.net/manual/Usage/Scanning.html#instream
export const scanneAvecClamd =
  ({
    cheminSocket,
    tailleMorceau = TAILLE_MORCEAU_PAR_DEFAUT,
  }: ConfigurationClamd): Scanneur =>
  (flux) =>
    new Promise<ResultatScan>((resolve, reject) => {
      const socket = connect(cheminSocket);
      const reponse: Buffer[] = [];
      let termine = false;

      const conclus = (issue: () => void) => {
        if (termine) return;
        termine = true;
        flux.destroy();
        socket.destroy();
        issue();
      };

      socket.on('data', (donnees: Buffer) => reponse.push(donnees));
      const conclusAvecLaReponse = () => {
        const texte = Buffer.concat(reponse).toString().replace(/\0+$/, '').trim();
        conclus(() => resolve(interpreteReponse(texte)));
      };
      socket.on('end', conclusAvecLaReponse);
      // clamd peut couper la connexion (ex : StreamMaxLength dépassé) pendant
      // qu'on écrit encore : si une réponse est déjà arrivée, elle fait foi.
      const echoue = (erreur: Error) => {
        if (reponse.length > 0) conclusAvecLaReponse();
        else conclus(() => reject(erreur));
      };
      socket.on('error', echoue);
      flux.on('error', echoue);

      const ecrit = async (donnees: Buffer) => {
        if (termine) return;
        // Respecte la contre-pression : on attend que le socket se vide.
        if (!socket.write(donnees)) {
          await new Promise<void>((resolve) => {
            // On retire les deux écouteurs dès que l'un se déclenche,
            // sinon ils s'accumulent à chaque attente.
            const reprends = () => {
              socket.off('drain', reprends);
              socket.off('close', reprends);
              resolve();
            };
            socket.on('drain', reprends);
            socket.on('close', reprends);
          });
        }
      };

      socket.on('connect', async () => {
        try {
          await ecrit(Buffer.from('zINSTREAM\0'));
          for await (const donnees of flux) {
            const tampon = Buffer.isBuffer(donnees) ? donnees : Buffer.from(donnees);
            for (let debut = 0; debut < tampon.length; debut += tailleMorceau) {
              if (termine) return;
              await ecrit(prefixeParSaTaille(tampon.subarray(debut, debut + tailleMorceau)));
            }
          }
          await ecrit(Buffer.alloc(4));
        } catch (erreur) {
          echoue(erreur as Error);
        }
      });
    });
