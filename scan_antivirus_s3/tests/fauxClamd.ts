import { createServer, type Server } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type FauxClamd = {
  cheminSocket: string;
  contenusRecus: Buffer[];
  ferme: () => Promise<void>;
};

const COMMANDE_INSTREAM = Buffer.from('zINSTREAM\0');

// Implémente le protocole INSTREAM de clamd :
// commande `zINSTREAM\0`, puis des morceaux préfixés de leur taille (uint32 BE),
// terminés par un morceau de taille 0. Répond une ligne terminée par `\0`.
export const demarreFauxClamd = async (
  reponse: (contenu: Buffer) => string,
  { limiteTaille }: { limiteTaille?: number } = {}
): Promise<FauxClamd> => {
  const cheminSocket = join(
    mkdtempSync(join(tmpdir(), 'faux-clamd-')),
    'clamd.ctl'
  );
  const contenusRecus: Buffer[] = [];

  const serveur: Server = createServer((socket) => {
    let tampon = Buffer.alloc(0);
    const morceaux: Buffer[] = [];
    let commandeLue = false;

    socket.on('data', (donnees: Buffer) => {
      tampon = Buffer.concat([tampon, donnees]);

      if (!commandeLue) {
        if (tampon.length < COMMANDE_INSTREAM.length) return;
        const commande = tampon.subarray(0, COMMANDE_INSTREAM.length);
        if (!commande.equals(COMMANDE_INSTREAM)) {
          socket.end('UNKNOWN COMMAND\0');
          return;
        }
        commandeLue = true;
        tampon = tampon.subarray(COMMANDE_INSTREAM.length);
      }

      while (tampon.length >= 4) {
        const taille = tampon.readUInt32BE(0);
        if (taille === 0) {
          const contenu = Buffer.concat(morceaux);
          contenusRecus.push(contenu);
          socket.end(`${reponse(contenu)}\0`);
          return;
        }
        if (tampon.length < 4 + taille) return;
        morceaux.push(tampon.subarray(4, 4 + taille));
        tampon = tampon.subarray(4 + taille);

        // Comme clamd quand StreamMaxLength est dépassé : il répond, puis coupe.
        const recu = morceaux.reduce((total, m) => total + m.length, 0);
        if (limiteTaille !== undefined && recu > limiteTaille) {
          socket.end('INSTREAM size limit exceeded. ERROR\0');
          socket.destroySoon();
          return;
        }
      }
    });
  });

  await new Promise<void>((resolve) => serveur.listen(cheminSocket, resolve));

  return {
    cheminSocket,
    contenusRecus,
    ferme: () =>
      new Promise<void>((resolve) => serveur.close(() => resolve())),
  };
};
