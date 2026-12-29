# Mise en veille des applications

Éteint des applications Clever Cloud pendant une période donnée, et affiche une page de maintenance à la place.

## Principe

Quand une application Clever Cloud est éteinte, ses domaines répondent une 404. Pour l'éviter, on les bascule vers une application dédiée, qui répond la page de maintenance avec un code 503 sur toutes les adresses.

| Fichier                                                            | Rôle                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| [`page/page-indisponibilite.html`](page/page-indisponibilite.html) | Page de maintenance, autonome (images et police incluses)     |
| [`scripts/applications.sh`](scripts/applications.sh)               | Applications et domaines concernés                            |
| [`scripts/eteindre.sh`](scripts/eteindre.sh)                       | Bascule les domaines vers la page de maintenance, puis éteint |
| [`scripts/rallumer.sh`](scripts/rallumer.sh)                       | Rallume les applications, puis leur rend leurs domaines       |

## Prérequis

- [`clever-tools`](https://www.clever.cloud/developers/doc/tools/cli/), connecté avec `clever login`
- les droits sur toutes les applications concernées
- l'application de maintenance déployée et allumée

## Créer l'application de maintenance

À faire une seule fois, dans un dossier dédié en dehors de ce dépôt :

```sh
mkdir page-maintenance && cd page-maintenance
cp <ce-depot>/mise_en_veille_apps/page/page-indisponibilite.html index.html
git init && git add index.html && git commit -m "Ajoute la page de maintenance"

clever create --type static <nom-app-maintenance> --org <organisation>
clever env set SERVER_MAINTENANCE_MODE true
clever env set SERVER_MAINTENANCE_MODE_FILE index.html
clever env set SERVER_HEALTH true
clever env set CC_HEALTH_CHECK_PATH /health
clever deploy
```

`SERVER_HEALTH` et `CC_HEALTH_CHECK_PATH` sont indispensables : sans eux, Clever Cloud voit une 503 sur `/` et refuse le déploiement.

## Mettre en veille

1. **Mettre à jour les dates** dans `page/page-indisponibilite.html` (chercher `DATES DE MAINTENANCE`), recopier le fichier dans `index.html` de l'application de maintenance, commiter, puis `clever deploy`.
2. **Renseigner `scripts/applications.sh`** :

   ```bash
   APP_MAINTENANCE="nom-app-maintenance"

   APPLICATIONS=(
     "nom-app-1|domaine1.fr www.domaine1.fr"
     "nom-app-2|domaine2.fr"
   )
   ```

   - Les domaines s'écrivent sans `https://` ni `/` final, séparés par un espace.
   - Lister **tous** les domaines : un domaine oublié affichera une 404. Pour les retrouver : `clever domain --app <nom-app>`.
   - Si deux applications portent le même nom, utiliser leur identifiant `app_…`.

3. **Éteindre** :

   ```sh
   ./scripts/eteindre.sh
   ```

## Remettre en ligne

Avec le même `applications.sh` :

```sh
./scripts/rallumer.sh
```

## Bon à savoir

- Les deux scripts vérifient la configuration, puis demandent de taper `oui` avant toute modification.
- Prévoir une courte coupure pendant la bascule de chaque domaine.
- Les codes HTTP affichés à la fin sont indicatifs : ils peuvent avoir quelques secondes de retard.
- Une application éteinte n'exécute plus ses crons.
- Si un WAF est placé devant les applications, il peut remplacer la page par la sienne en recevant une 503. Pour l'éviter, ajouter `SERVER_MAINTENANCE_MODE_STATUS=200` à l'application de maintenance.

## En cas de problème

En cas d'échec sur une application, le script continue avec les autres et liste à la fin celles à reprendre. Il peut être relancé sans risque : ce qui est déjà fait n'est pas refait.

| Situation                          | Ce que fait le script                                                |
| ---------------------------------- | -------------------------------------------------------------------- |
| Application ou domaine introuvable | S'arrête avant toute modification                                    |
| Bascule d'un domaine impossible    | Le remet sur son application d'origine                               |
| Une application ne redémarre pas   | Laisse ses domaines sur la page de maintenance                       |
| Domaine « sur AUCUNE application » | À remettre à la main : `clever domain add <domaine> --app <nom-app>` |
