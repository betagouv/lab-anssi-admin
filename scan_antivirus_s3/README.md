# Scan antivirus S3

Scanne chaque nuit **tous les objets** d'une liste de buckets S3 avec ClamAV.

Tourne chez Clever Cloud en [task](https://www.clever.cloud/developers/doc/deploy/tasks/) :
une instance démarre, lance le scan, puis s'arrête.

```mermaid
flowchart LR
  GH["GitHub Actions<br/>cron 3h UTC"] -- clever restart --> T["Task Clever<br/>npm start"]
  T -- ListObjectsV2 / GetObject --> S3[("Buckets S3")]
  T -- INSTREAM --> C["clamd<br/>/run/clamav/clamd.ctl"]
  T -- "si problème" --> W["Webhook<br/>Mattermost / Slack"]
```

Les objets sont envoyés à `clamd` en flux, via le
[protocole INSTREAM](https://docs.clamav.net/manual/Usage/Scanning.html#instream) :
ils ne sont jamais écrits sur disque ni chargés entièrement en mémoire.

## Résultat

À la fin du scan, un résumé est écrit dans les logs :

```
Scan antivirus S3 : 1234 objets scannés, 1 fichier(s) infecté(s), 1 erreur(s).

Fichiers infectés :
- mon-bucket/dossier/fichier.pdf : Eicar-Test-Signature

Erreurs :
- mon-bucket/archive.zip : INSTREAM size limit exceeded. ERROR
```

S'il y a au moins un fichier infecté ou une erreur, ce résumé est aussi posté sur
`ALERT_WEBHOOK_URL`.

| Code de sortie | Signification                                            |
| -------------- | -------------------------------------------------------- |
| `0`            | Tous les objets sont sains                               |
| `1`            | Au moins un fichier infecté, ou un objet non scanné      |
| `2`            | Erreur fatale (configuration invalide, alerte non envoyée…) |

Un objet que `clamd` n'a pas pu scanner est toujours compté **en erreur**, jamais comme
sain. Le cas le plus courant : un fichier plus gros que la limite `StreamMaxLength` de
`clamd`.

Le scan ne modifie jamais les buckets : pas de suppression, de déplacement ni de tag.

## Configuration

| Variable                            | Obligatoire | Description                                                                                  |
| ----------------------------------- | ----------- | -------------------------------------------------------------------------------------------- |
| `S3_BUCKETS_TO_SCAN`                | oui         | Noms des buckets à scanner, séparés par des espaces                                          |
| `S3_<bucket>_endpoint`              | oui         | Endpoint S3 du bucket. `https://` est ajouté s'il manque                                     |
| `S3_<bucket>_access_key_id`         | oui         | Identifiant d'accès au bucket (lecture seule suffisante)                                     |
| `S3_<bucket>_secret_access_key`     | oui         | Secret d'accès au bucket                                                                     |
| `ALERT_WEBHOOK_URL`                 | non         | Webhook entrant Mattermost ou Slack. Sans elle, aucune alerte n'est envoyée                  |
| `CLAMAV_SOCKET`                     | non         | Socket unix de `clamd`. Par défaut : `/run/clamav/clamd.ctl` (celui de Clever Cloud)         |

Comme pour `export_backup`, dans les noms de variables, les `-` du nom du bucket
deviennent des `_`. Exemple pour `S3_BUCKETS_TO_SCAN="mss-pieces-jointes"` :

```
S3_mss_pieces_jointes_endpoint=cellar-c2.services.clever-cloud.com
S3_mss_pieces_jointes_access_key_id=…
S3_mss_pieces_jointes_secret_access_key=…
```

Toutes les variables manquantes sont listées d'un coup au démarrage.

## Déploiement chez Clever Cloud

Créer une application Node.js et lui définir, en plus des variables ci-dessus :

| Variable             | Valeur              | Pourquoi                                                              |
| -------------------- | ------------------- | --------------------------------------------------------------------- |
| `CC_APP_FOLDER`      | `scan_antivirus_s3` | L'application est dans un sous-dossier du dépôt                       |
| `CC_TASK`            | `true`              | L'instance s'arrête à la fin du scan                                  |
| `CC_RUN_COMMAND`     | `npm start`         | Obligatoire en mode task                                              |
| `CC_CLAMAV`          | `true`              | Démarre `clamd` et `freshclam` (signatures mises à jour toutes les 2h) |
| `CC_NODE_BUILD_TOOL` | `npm-ci`            | Installe exactement les versions du `package-lock.json`               |

**Taille de l'instance :** `clamd` consomme environ 1 Go de mémoire à lui seul. Prévoir un
scaler avec suffisamment de RAM pour éviter un OOM.

La version de Node vient du champ `engines.node` du `package.json` : Clever Cloud ignore
le `.nvmrc`. Node exécute directement le TypeScript ([type stripping](https://nodejs.org/api/typescript.html#type-stripping)),
il n'y a donc pas d'étape de build.

### Workflows GitHub

| Workflow                           | Rôle                                                                 |
| ---------------------------------- | -------------------------------------------------------------------- |
| `scan_antivirus_s3_ci.yml`         | Typecheck et tests sur chaque push/PR touchant `scan_antivirus_s3/`  |
| `scan_antivirus_s3_deploiement.yml` | Déploiement en DÉMO puis en PROD                                     |
| `scan_antivirus_s3.yml`            | Lance le scan chaque nuit à 3h UTC (`clever restart`)                |

Ils ont besoin du secret `CLEVER_CLOUD_SCAN_ANTIVIRUS_S3_ID_APP` dans les environnements
GitHub `DEMO`, `PROD` et `SCHEDULED_PROD`.

> ⚠️ L'application étant une task, **chaque déploiement lance aussi un scan complet**,
> en DÉMO puis en PROD.

## Développement

```shell
npm install
npm test           # tests (vitest)
npm run test:watch # tests en continu
npm run typecheck  # vérification des types (tsc)
```

Les tests n'ont besoin ni de ClamAV ni de S3 : `tests/fauxClamd.ts` implémente le
protocole INSTREAM sur un socket unix temporaire, et le client S3 est remplacé par un faux.

### Essayer contre un vrai `clamd`

```shell
mkdir -p /tmp/clamd && chmod 777 /tmp/clamd
docker run -d --name clamd -v /tmp/clamd:/tmp clamav/clamav:stable
# Attendre que le socket /tmp/clamd/clamd.sock apparaisse (téléchargement des signatures).

CLAMAV_SOCKET=/tmp/clamd/clamd.sock \
S3_BUCKETS_TO_SCAN=mon-bucket \
S3_mon_bucket_endpoint=… \
S3_mon_bucket_access_key_id=… \
S3_mon_bucket_secret_access_key=… \
npm start
```

Pour vérifier la détection, déposer dans le bucket un fichier contenant la
[chaîne de test EICAR](https://www.eicar.org/download-anti-malware-testfile/).
