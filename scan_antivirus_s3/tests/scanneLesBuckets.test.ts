import { describe, expect, it } from 'vitest';
import { Readable } from 'node:stream';
import { scanneLesBuckets, type Bucket } from '../src/scanneLesBuckets.ts';
import type { ResultatScan, Scanneur } from '../src/clamd.ts';

const unBucket = (nom: string, objets: Record<string, string>): Bucket => ({
  nom,
  listeLesCles: async function* () {
    yield* Object.keys(objets);
  },
  lis: async (cle) => Readable.from([Buffer.from(objets[cle]!)]),
});

const lisTout = async (flux: Readable) => {
  const morceaux: Buffer[] = [];
  for await (const m of flux) morceaux.push(m);
  return Buffer.concat(morceaux).toString();
};

// Faux scanneur : un contenu qui commence par « VIRUS: » est infecté.
const scanneurQuiDetecte: Scanneur = async (flux) => {
  const contenu = await lisTout(flux);
  return contenu.startsWith('VIRUS:')
    ? { statut: 'INFECTE', signature: contenu.slice('VIRUS:'.length) }
    : { statut: 'SAIN' };
};

const journalMuet = { info: () => {}, erreur: () => {} };

describe('Le scan des buckets', () => {
  it('scanne tous les objets de tous les buckets', async () => {
    const scannes: string[] = [];
    const scanne: Scanneur = async (flux) => {
      scannes.push(await lisTout(flux));
      return { statut: 'SAIN' };
    };

    const rapport = await scanneLesBuckets({
      buckets: [
        unBucket('documents', { 'a.pdf': 'A', 'b.pdf': 'B' }),
        unBucket('images', { 'c.png': 'C' }),
      ],
      scanne,
      journal: journalMuet,
    });

    expect(scannes).toEqual(['A', 'B', 'C']);
    expect(rapport.nombreObjetsScannes).toBe(3);
  });

  it('rapporte un rapport vide quand tout est sain', async () => {
    const rapport = await scanneLesBuckets({
      buckets: [unBucket('documents', { 'a.pdf': 'A' })],
      scanne: scanneurQuiDetecte,
      journal: journalMuet,
    });

    expect(rapport).toEqual({
      nombreObjetsScannes: 1,
      infectes: [],
      erreurs: [],
    });
  });

  it('liste les objets infectés avec leur bucket et leur signature', async () => {
    const rapport = await scanneLesBuckets({
      buckets: [
        unBucket('documents', {
          'sain.pdf': 'A',
          'malveillant.pdf': 'VIRUS:Eicar-Test-Signature',
        }),
      ],
      scanne: scanneurQuiDetecte,
      journal: journalMuet,
    });

    expect(rapport.infectes).toEqual([
      {
        bucket: 'documents',
        cle: 'malveillant.pdf',
        signature: 'Eicar-Test-Signature',
      },
    ]);
  });

  it("liste les objets que clamd n'a pas pu scanner, et continue avec les suivants", async () => {
    const scanne: Scanneur = async (flux) => {
      const contenu = await lisTout(flux);
      return contenu === 'TROP GROS'
        ? ({ statut: 'ERREUR', message: 'INSTREAM size limit exceeded. ERROR' } as ResultatScan)
        : { statut: 'SAIN' };
    };

    const rapport = await scanneLesBuckets({
      buckets: [unBucket('documents', { 'gros.zip': 'TROP GROS', 'petit.txt': 'ok' })],
      scanne,
      journal: journalMuet,
    });

    expect(rapport.erreurs).toEqual([
      {
        bucket: 'documents',
        cle: 'gros.zip',
        message: 'INSTREAM size limit exceeded. ERROR',
      },
    ]);
    expect(rapport.nombreObjetsScannes).toBe(2);
  });

  it("liste en erreur un objet dont la lecture ou le scan échoue, et continue", async () => {
    const bucket: Bucket = {
      ...unBucket('documents', { 'illisible.pdf': 'x', 'lisible.pdf': 'y' }),
      lis: async (cle) => {
        if (cle === 'illisible.pdf') throw new Error('AccessDenied');
        return Readable.from([Buffer.from('y')]);
      },
    };

    const rapport = await scanneLesBuckets({
      buckets: [bucket],
      scanne: scanneurQuiDetecte,
      journal: journalMuet,
    });

    expect(rapport.erreurs).toEqual([
      { bucket: 'documents', cle: 'illisible.pdf', message: 'AccessDenied' },
    ]);
    expect(rapport.nombreObjetsScannes).toBe(2);
  });

  it("liste en erreur un bucket qu'on ne peut pas parcourir, et passe au suivant", async () => {
    const bucketInaccessible: Bucket = {
      nom: 'inaccessible',
      listeLesCles: async function* () {
        throw new Error('NoSuchBucket');
      },
      lis: async () => Readable.from([]),
    };

    const rapport = await scanneLesBuckets({
      buckets: [bucketInaccessible, unBucket('documents', { 'a.pdf': 'A' })],
      scanne: scanneurQuiDetecte,
      journal: journalMuet,
    });

    expect(rapport.erreurs).toEqual([
      { bucket: 'inaccessible', message: 'NoSuchBucket' },
    ]);
    expect(rapport.nombreObjetsScannes).toBe(1);
  });

  it('journalise les infections au fil du scan', async () => {
    const erreurs: string[] = [];

    await scanneLesBuckets({
      buckets: [unBucket('documents', { 'm.pdf': 'VIRUS:Eicar' })],
      scanne: scanneurQuiDetecte,
      journal: { info: () => {}, erreur: (m) => erreurs.push(m) },
    });

    expect(erreurs).toEqual(['[INFECTÉ] documents/m.pdf : Eicar']);
  });
});
