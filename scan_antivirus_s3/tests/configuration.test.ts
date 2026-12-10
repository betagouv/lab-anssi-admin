import { describe, expect, it } from 'vitest';
import { lisLaConfiguration } from '../src/configuration.ts';

const environnementValide = {
  S3_BUCKETS_TO_SCAN: 'documents mss-pieces-jointes',
  S3_documents_endpoint: 'https://cellar-c2.services.clever-cloud.com',
  S3_documents_access_key_id: 'id-documents',
  S3_documents_secret_access_key: 'secret-documents',
  S3_mss_pieces_jointes_endpoint: 'cellar-c2.services.clever-cloud.com',
  S3_mss_pieces_jointes_access_key_id: 'id-mss',
  S3_mss_pieces_jointes_secret_access_key: 'secret-mss',
};

describe('La configuration', () => {
  it('lit la liste des buckets à scanner et leurs accès', () => {
    const configuration = lisLaConfiguration(environnementValide);

    expect(configuration.buckets).toEqual([
      {
        nom: 'documents',
        endpoint: 'https://cellar-c2.services.clever-cloud.com',
        accessKeyId: 'id-documents',
        secretAccessKey: 'secret-documents',
      },
      {
        nom: 'mss-pieces-jointes',
        endpoint: 'https://cellar-c2.services.clever-cloud.com',
        accessKeyId: 'id-mss',
        secretAccessKey: 'secret-mss',
      },
    ]);
  });

  it('ajoute https:// aux endpoints sans schéma (même format que pour rclone dans export_backup)', () => {
    const configuration = lisLaConfiguration(environnementValide);

    expect(configuration.buckets[1]!.endpoint).toBe(
      'https://cellar-c2.services.clever-cloud.com'
    );
  });

  it('tolère les espaces multiples et les retours à la ligne dans la liste des buckets', () => {
    const configuration = lisLaConfiguration({
      ...environnementValide,
      S3_BUCKETS_TO_SCAN: '  documents \n  mss-pieces-jointes  ',
    });

    expect(configuration.buckets.map((b) => b.nom)).toEqual([
      'documents',
      'mss-pieces-jointes',
    ]);
  });

  it('utilise le socket clamd de Clever Cloud par défaut', () => {
    expect(lisLaConfiguration(environnementValide).cheminSocketClamd).toBe(
      '/run/clamav/clamd.ctl'
    );
  });

  it('permet de surcharger le socket clamd', () => {
    const configuration = lisLaConfiguration({
      ...environnementValide,
      CLAMAV_SOCKET: '/tmp/clamd.sock',
    });

    expect(configuration.cheminSocketClamd).toBe('/tmp/clamd.sock');
  });

  it("lit l'URL du webhook d'alerte quand elle est fournie", () => {
    const configuration = lisLaConfiguration({
      ...environnementValide,
      ALERT_WEBHOOK_URL: 'https://mattermost.exemple/hooks/abc',
    });

    expect(configuration.urlWebhookAlerte).toBe(
      'https://mattermost.exemple/hooks/abc'
    );
  });

  it("refuse une configuration sans liste de buckets", () => {
    expect(() => lisLaConfiguration({})).toThrow(
      'Vous devez définir S3_BUCKETS_TO_SCAN'
    );
  });

  it('refuse une liste de buckets vide', () => {
    expect(() => lisLaConfiguration({ S3_BUCKETS_TO_SCAN: '  ' })).toThrow(
      'S3_BUCKETS_TO_SCAN ne contient aucun bucket'
    );
  });

  it("liste toutes les variables manquantes d'un coup", () => {
    expect(() =>
      lisLaConfiguration({ S3_BUCKETS_TO_SCAN: 'mon-bucket' })
    ).toThrow(
      [
        'Vous devez définir S3_mon_bucket_endpoint',
        'Vous devez définir S3_mon_bucket_access_key_id',
        'Vous devez définir S3_mon_bucket_secret_access_key',
      ].join('\n')
    );
  });
});
