import { describe, expect, it } from 'vitest';
import { Readable } from 'node:stream';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  type S3Client,
} from '@aws-sdk/client-s3';
import { bucketS3 } from '../src/bucketS3.ts';

type Commande = ListObjectsV2Command | GetObjectCommand;

const unFauxClientS3 = (repond: (commande: Commande) => unknown) => {
  const commandesRecues: Commande[] = [];
  const client = {
    send: async (commande: Commande) => {
      commandesRecues.push(commande);
      return repond(commande);
    },
  } as unknown as S3Client;
  return { client, commandesRecues };
};

const toutesLesCles = async (cles: AsyncIterable<string>) => {
  const resultat: string[] = [];
  for await (const cle of cles) resultat.push(cle);
  return resultat;
};

describe('Le bucket S3', () => {
  it('liste les clés de toutes les pages du bucket', async () => {
    const { client, commandesRecues } = unFauxClientS3((commande) => {
      const { ContinuationToken } = (commande as ListObjectsV2Command).input;
      return ContinuationToken === undefined
        ? {
            Contents: [{ Key: 'a.pdf' }, { Key: 'b.pdf' }],
            IsTruncated: true,
            NextContinuationToken: 'page-2',
          }
        : { Contents: [{ Key: 'c.pdf' }], IsTruncated: false };
    });

    const cles = await toutesLesCles(
      bucketS3('documents', client).listeLesCles()
    );

    expect(cles).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(
      commandesRecues.map((c) => (c as ListObjectsV2Command).input)
    ).toEqual([
      { Bucket: 'documents', ContinuationToken: undefined },
      { Bucket: 'documents', ContinuationToken: 'page-2' },
    ]);
  });

  it("ne liste rien pour un bucket vide", async () => {
    const { client } = unFauxClientS3(() => ({ IsTruncated: false }));

    const cles = await toutesLesCles(bucketS3('vide', client).listeLesCles());

    expect(cles).toEqual([]);
  });

  it('ignore les « dossiers » (clés se terminant par /), qui sont vides', async () => {
    const { client } = unFauxClientS3(() => ({
      Contents: [{ Key: 'dossier/', Size: 0 }, { Key: 'dossier/a.pdf' }],
      IsTruncated: false,
    }));

    const cles = await toutesLesCles(bucketS3('docs', client).listeLesCles());

    expect(cles).toEqual(['dossier/a.pdf']);
  });

  it("lit le contenu d'un objet sous forme de flux", async () => {
    const { client, commandesRecues } = unFauxClientS3(() => ({
      Body: Readable.from([Buffer.from('contenu')]),
    }));

    const flux = await bucketS3('documents', client).lis('a.pdf');

    const morceaux: Buffer[] = [];
    for await (const m of flux) morceaux.push(m);
    expect(Buffer.concat(morceaux).toString()).toBe('contenu');
    expect((commandesRecues[0] as GetObjectCommand).input).toEqual({
      Bucket: 'documents',
      Key: 'a.pdf',
    });
  });

  it("échoue clairement si l'objet n'a pas de contenu lisible", async () => {
    const { client } = unFauxClientS3(() => ({}));

    await expect(bucketS3('documents', client).lis('a.pdf')).rejects.toThrow(
      'Contenu illisible pour documents/a.pdf'
    );
  });
});
