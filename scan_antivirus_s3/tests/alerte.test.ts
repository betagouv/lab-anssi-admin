import { describe, expect, it } from 'vitest';
import {
  alerteSiNecessaire,
  codeDeSortie,
  resumeDuRapport,
} from '../src/alerte.ts';
import type { Rapport } from '../src/scanneLesBuckets.ts';

const rapportSain: Rapport = { nombreObjetsScannes: 12, infectes: [], erreurs: [] };

const rapportAvecProblemes: Rapport = {
  nombreObjetsScannes: 12,
  infectes: [{ bucket: 'documents', cle: 'm.pdf', signature: 'Eicar' }],
  erreurs: [
    { bucket: 'documents', cle: 'gros.zip', message: 'size limit exceeded' },
    { bucket: 'inaccessible', message: 'NoSuchBucket' },
  ],
};

const unFauxFetch = () => {
  const appels: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    appels.push({ url, init });
    return new Response(null, { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, appels };
};

describe('Le résumé du rapport', () => {
  it('indique que tout est sain', () => {
    expect(resumeDuRapport(rapportSain)).toBe(
      'Scan antivirus S3 : 12 objets scannés, aucun fichier infecté, aucune erreur.'
    );
  });

  it('détaille les fichiers infectés et les erreurs', () => {
    expect(resumeDuRapport(rapportAvecProblemes)).toBe(
      [
        'Scan antivirus S3 : 12 objets scannés, 1 fichier(s) infecté(s), 2 erreur(s).',
        '',
        'Fichiers infectés :',
        '- documents/m.pdf : Eicar',
        '',
        'Erreurs :',
        '- documents/gros.zip : size limit exceeded',
        '- inaccessible : NoSuchBucket',
      ].join('\n')
    );
  });
});

describe('Le code de sortie', () => {
  it('vaut 0 quand tout est sain', () => {
    expect(codeDeSortie(rapportSain)).toBe(0);
  });

  it('vaut 1 dès qu’un fichier est infecté ou en erreur', () => {
    expect(codeDeSortie({ ...rapportSain, infectes: rapportAvecProblemes.infectes })).toBe(1);
    expect(codeDeSortie({ ...rapportSain, erreurs: rapportAvecProblemes.erreurs })).toBe(1);
  });
});

describe("L'alerte", () => {
  it("poste le résumé sur le webhook quand il y a un problème", async () => {
    const { fetch, appels } = unFauxFetch();

    await alerteSiNecessaire(rapportAvecProblemes, {
      urlWebhook: 'https://mattermost.exemple/hooks/abc',
      fetch,
    });

    expect(appels).toHaveLength(1);
    expect(appels[0]!.url).toBe('https://mattermost.exemple/hooks/abc');
    expect(appels[0]!.init.method).toBe('POST');
    expect(appels[0]!.init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(appels[0]!.init.body as string)).toEqual({
      text: `:rotating_light: ${resumeDuRapport(rapportAvecProblemes)}`,
    });
  });

  it("n'envoie rien quand tout est sain", async () => {
    const { fetch, appels } = unFauxFetch();

    await alerteSiNecessaire(rapportSain, { urlWebhook: 'https://x', fetch });

    expect(appels).toHaveLength(0);
  });

  it("n'envoie rien quand aucun webhook n'est configuré", async () => {
    const { fetch, appels } = unFauxFetch();

    await alerteSiNecessaire(rapportAvecProblemes, { fetch });

    expect(appels).toHaveLength(0);
  });

  it('échoue si le webhook répond en erreur', async () => {
    const fetch = (async () =>
      new Response('ko', { status: 500 })) as typeof globalThis.fetch;

    await expect(
      alerteSiNecessaire(rapportAvecProblemes, { urlWebhook: 'https://x', fetch })
    ).rejects.toThrow("L'envoi de l'alerte a échoué (HTTP 500)");
  });
});
