#!/usr/bin/env bash
# Sort les applications de maintenance : les rallume, puis leur rend leurs domaines une fois démarrées.

source "$(dirname "${BASH_SOURCE[0]}")/applications.sh" || exit 1

set -uo pipefail

log() { echo "[$(date '+%H:%M:%S')] $*"; }
erreur() { log "ERREUR : $*" >&2; }

est_allumee() {
  local statut
  statut=$(clever status --app "$1" --format json) || return 2
  grep -q '"status": *"running"' <<< "$statut"
}

# Affiche le domaine tel que Clever l'a enregistré (parfois avec un / final), ou rien s'il est absent
domaine_enregistre() {
  local domaines
  domaines=$(clever domain --app "$1") || return 2
  sed 's/^[* ] //' <<< "$domaines" | awk -v domaine="$2" '{ nom = $0; sub(/\/$/, "", nom); if (nom == domaine) { print; exit } }'
}

deplace_domaine() {
  local domaine=$1 source=$2 destination=$3 deja_la enregistre
  deja_la=$(domaine_enregistre "$destination" "$domaine") || return 1
  if [[ -n "$deja_la" ]]; then
    log "  $domaine est déjà sur $destination"
    return 0
  fi
  enregistre=$(domaine_enregistre "$source" "$domaine") || return 1
  if [[ -z "$enregistre" ]]; then
    erreur "$domaine n'est ni sur $source ni sur $destination"
    return 1
  fi

  log "  $domaine : retrait de $source"
  clever domain rm "$enregistre" --app "$source" || return 1
  log "  $domaine : ajout sur $destination"
  if ! clever domain add "$enregistre" --app "$destination"; then
    erreur "ajout impossible, je remets $domaine sur $source"
    clever domain add "$enregistre" --app "$source" \
      || erreur "$domaine n'est plus sur AUCUNE application, à remettre à la main"
    return 1
  fi
}

deplace_domaines() {
  local source=$1 destination=$2 domaine resultat=0
  shift 2
  for domaine in "$@"; do
    deplace_domaine "$domaine" "$source" "$destination" || resultat=1
  done
  return $resultat
}

verifie_configuration() {
  local ligne app domaine domaines sur_app sur_maintenance valide=0
  if [[ "$APP_MAINTENANCE ${APPLICATIONS[*]}" == *A_REMPLACER* ]]; then
    erreur "il reste des valeurs A_REMPLACER dans applications.sh"
    return 1
  fi
  log "Vérification de la configuration (rien n'est modifié)"
  est_allumee "$APP_MAINTENANCE"
  case $? in
    1) erreur "$APP_MAINTENANCE est éteinte"; valide=1 ;;
    2) erreur "$APP_MAINTENANCE est introuvable"; valide=1 ;;
  esac
  for ligne in "${APPLICATIONS[@]}"; do
    app=${ligne%%|*}
    read -ra domaines <<< "${ligne#*|}"
    if [[ "$ligne" != *"|"* || ${#domaines[@]} -eq 0 ]]; then
      erreur "ligne invalide : $ligne"; valide=1; continue
    fi
    for domaine in "${domaines[@]}"; do
      if ! sur_app=$(domaine_enregistre "$app" "$domaine") \
        || ! sur_maintenance=$(domaine_enregistre "$APP_MAINTENANCE" "$domaine"); then
        erreur "impossible de lire les domaines de $app ou de $APP_MAINTENANCE"; valide=1
      elif [[ -z "$sur_app$sur_maintenance" ]]; then
        erreur "$domaine n'est ni sur $app ni sur $APP_MAINTENANCE"; valide=1
      else
        log "  OK : $app -> $domaine"
      fi
    done
  done
  return $valide
}

demande_confirmation() {
  local reponse
  read -rp "$1 Tape \"oui\" pour continuer : " reponse
  [[ "$reponse" == "oui" ]] || { log "Abandon, rien n'a été modifié"; exit 1; }
}

affiche_codes_http() {
  local ligne domaine
  log "Codes HTTP des sites (attendu : $1)"
  for ligne in "${APPLICATIONS[@]}"; do
    for domaine in ${ligne#*|}; do
      log "  $domaine : $(curl -s -m 15 -o /dev/null -w '%{http_code}' "https://$domaine/")"
    done
  done
}

rallume() {
  local app=$1
  shift
  log "=== $app : remise en ligne ==="
  est_allumee "$app"
  case $? in
    0) log "  $app est déjà allumée" ;;
    1)
      log "  Démarrage de $app (peut prendre plusieurs minutes)"
      if ! clever restart --app "$app" --quiet; then
        erreur "$app n'a pas démarré, ses domaines restent sur la page de maintenance"
        return 1
      fi
      ;;
    *) return 1 ;;
  esac
  deplace_domaines "$APP_MAINTENANCE" "$app" "$@" || return 1
  log "  $app est en ligne"
}

verifie_configuration || { erreur "arrêt, rien n'a été modifié"; exit 1; }
demande_confirmation "Ces applications vont être RALLUMÉES."

echecs=()
for ligne in "${APPLICATIONS[@]}"; do
  app=${ligne%%|*}
  read -ra domaines <<< "${ligne#*|}"
  rallume "$app" "${domaines[@]}" || { erreur "échec pour $app"; echecs+=("$app"); }
done

affiche_codes_http "200 ou une redirection"

if [[ ${#echecs[@]} -gt 0 ]]; then
  erreur "à reprendre : ${echecs[*]} (le script peut être relancé sans risque)"
  exit 1
fi
log "Terminé : toutes les applications sont en ligne"
