import { Readable } from 'node:stream';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Bucket } from './scanneLesBuckets.ts';
import type { ConfigurationBucket } from './configuration.ts';

export const clientS3 = ({
  endpoint,
  accessKeyId,
  secretAccessKey,
}: ConfigurationBucket) =>
  new S3Client({
    endpoint,
    region: 'us-east-1', // Requis par le SDK, ignoré par Cellar.
    credentials: { accessKeyId, secretAccessKey },
  });

export const bucketS3 = (nom: string, client: S3Client): Bucket => ({
  nom,

  listeLesCles: async function* () {
    let ContinuationToken: string | undefined;
    do {
      const page = await client.send(
        new ListObjectsV2Command({ Bucket: nom, ContinuationToken })
      );
      for (const { Key } of page.Contents ?? []) {
        if (Key && !Key.endsWith('/')) yield Key;
      }
      ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (ContinuationToken);
  },

  lis: async (cle) => {
    const { Body } = await client.send(
      new GetObjectCommand({ Bucket: nom, Key: cle })
    );
    if (!(Body instanceof Readable))
      throw new Error(`Contenu illisible pour ${nom}/${cle}`);
    return Body;
  },
});
