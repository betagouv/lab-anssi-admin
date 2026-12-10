export type ConfigurationBucket = {
  nom: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export type Configuration = {
  buckets: ConfigurationBucket[];
  cheminSocketClamd: string;
  urlWebhookAlerte?: string;
};

type Environnement = Record<string, string | undefined>;

const SOCKET_CLAMD_CLEVER_CLOUD = '/run/clamav/clamd.ctl';

const avecSchema = (endpoint: string) =>
  /^https?:\/\//.test(endpoint) ? endpoint : `https://${endpoint}`;

export const lisLaConfiguration = (env: Environnement): Configuration => {
  const listeBuckets = env.S3_BUCKETS_TO_SCAN;
  if (listeBuckets === undefined)
    throw new Error('Vous devez définir S3_BUCKETS_TO_SCAN');

  const nomsBuckets = listeBuckets.split(/\s+/).filter(Boolean);
  if (nomsBuckets.length === 0)
    throw new Error('S3_BUCKETS_TO_SCAN ne contient aucun bucket');

  const manquantes: string[] = [];
  const lis = (variable: string) => {
    const valeur = env[variable];
    if (valeur === undefined) manquantes.push(variable);
    return valeur ?? '';
  };

  // Même convention que export_backup : les « - » deviennent des « _ ».
  const buckets = nomsBuckets.map((nom) => {
    const prefixe = `S3_${nom.replaceAll('-', '_')}`;
    return {
      nom,
      endpoint: avecSchema(lis(`${prefixe}_endpoint`)),
      accessKeyId: lis(`${prefixe}_access_key_id`),
      secretAccessKey: lis(`${prefixe}_secret_access_key`),
    };
  });

  if (manquantes.length > 0)
    throw new Error(manquantes.map((v) => `Vous devez définir ${v}`).join('\n'));

  return {
    buckets,
    cheminSocketClamd: env.CLAMAV_SOCKET ?? SOCKET_CLAMD_CLEVER_CLOUD,
    ...(env.ALERT_WEBHOOK_URL && { urlWebhookAlerte: env.ALERT_WEBHOOK_URL }),
  };
};
