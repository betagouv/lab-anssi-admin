import { afterEach, describe, expect, it } from 'vitest';
import { Readable } from 'node:stream';
import { scanneAvecClamd } from '../src/clamd.ts';
import { demarreFauxClamd, type FauxClamd } from './fauxClamd.ts';

describe('Le client clamd', () => {
  let clamd: FauxClamd | undefined;

  afterEach(async () => {
    await clamd?.ferme();
    clamd = undefined;
  });

  it('envoie le contenu du flux à clamd via INSTREAM', async () => {
    clamd = await demarreFauxClamd(() => 'stream: OK');
    const scanne = scanneAvecClamd({ cheminSocket: clamd.cheminSocket });

    await scanne(Readable.from([Buffer.from('bonjour '), Buffer.from('ANSSI')]));

    expect(clamd.contenusRecus).toHaveLength(1);
    expect(clamd.contenusRecus[0]!.toString()).toBe('bonjour ANSSI');
  });

  it("indique qu'un fichier est sain quand clamd répond OK", async () => {
    clamd = await demarreFauxClamd(() => 'stream: OK');
    const scanne = scanneAvecClamd({ cheminSocket: clamd.cheminSocket });

    const resultat = await scanne(Readable.from([Buffer.from('rien')]));

    expect(resultat).toEqual({ statut: 'SAIN' });
  });

  it("indique qu'un fichier est infecté, avec le nom de la signature, quand clamd répond FOUND", async () => {
    clamd = await demarreFauxClamd(() => 'stream: Eicar-Test-Signature FOUND');
    const scanne = scanneAvecClamd({ cheminSocket: clamd.cheminSocket });

    const resultat = await scanne(Readable.from([Buffer.from('X5O!P%@AP')]));

    expect(resultat).toEqual({
      statut: 'INFECTE',
      signature: 'Eicar-Test-Signature',
    });
  });

  it("remonte une erreur quand clamd n'a pas pu scanner (ex : taille limite dépassée)", async () => {
    clamd = await demarreFauxClamd(
      () => 'INSTREAM size limit exceeded. ERROR'
    );
    const scanne = scanneAvecClamd({ cheminSocket: clamd.cheminSocket });

    const resultat = await scanne(Readable.from([Buffer.from('trop gros')]));

    expect(resultat).toEqual({
      statut: 'ERREUR',
      message: 'INSTREAM size limit exceeded. ERROR',
    });
  });

  it("remonte une erreur (sans planter) quand clamd coupe la connexion en cours d'envoi", async () => {
    clamd = await demarreFauxClamd(() => 'stream: OK', { limiteTaille: 10 });
    const scanne = scanneAvecClamd({
      cheminSocket: clamd.cheminSocket,
      tailleMorceau: 4,
    });
    const grosContenu = Array.from({ length: 2000 }, () =>
      Buffer.alloc(16 * 1024, 'a')
    );

    const resultat = await scanne(Readable.from(grosContenu));

    expect(resultat).toEqual({
      statut: 'ERREUR',
      message: 'INSTREAM size limit exceeded. ERROR',
    });
  });

  it("n'accumule pas d'écouteurs sur le socket quand la contre-pression se déclenche souvent", async () => {
    const avertissements: string[] = [];
    const surAvertissement = (avertissement: Error) =>
      avertissements.push(avertissement.name);
    process.on('warning', surAvertissement);
    clamd = await demarreFauxClamd(() => 'stream: OK');
    const scanne = scanneAvecClamd({
      cheminSocket: clamd.cheminSocket,
      tailleMorceau: 1024 * 1024,
    });
    // Des morceaux bien plus gros que le tampon du socket : chaque écriture
    // déclenche une attente de « drain ».
    const grosContenu = Array.from({ length: 30 }, () =>
      Buffer.alloc(1024 * 1024, 'a')
    );

    try {
      await scanne(Readable.from(grosContenu));
      // Les avertissements de Node sont émis de façon asynchrone.
      await new Promise((r) => setImmediate(r));
    } finally {
      process.off('warning', surAvertissement);
    }

    expect(avertissements).not.toContain('MaxListenersExceededWarning');
  });

  it('découpe les gros flux en morceaux qui sont tous transmis', async () => {
    clamd = await demarreFauxClamd(() => 'stream: OK');
    const scanne = scanneAvecClamd({
      cheminSocket: clamd.cheminSocket,
      tailleMorceau: 3,
    });

    await scanne(Readable.from([Buffer.from('abcdefghij')]));

    expect(clamd.contenusRecus[0]!.toString()).toBe('abcdefghij');
  });

  it("rejette si le socket clamd n'est pas joignable", async () => {
    const scanne = scanneAvecClamd({ cheminSocket: '/chemin/inexistant.ctl' });

    await expect(
      scanne(Readable.from([Buffer.from('x')]))
    ).rejects.toThrow();
  });
});
