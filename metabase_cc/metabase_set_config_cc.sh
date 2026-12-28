#!/bin/bash

CONFIG_PROVIDER_METABASE_VERSION_ID_ANSSIDEMO="config_59d98dd3-d973-4c93-af05-3aa19e7b9b83"
CONFIG_PROVIDER_METABASE_VERSION_ID_ANSSI="config_fa9f4d04-9bdc-4b69-9656-8aa4154e8e63"
API_GITHUB_METABASE_RELEASES="https://api.github.com/repos/metabase/metabase/releases"
REPOSITORY_METABASE_DOMAIN="https://downloads.metabase.com"


# ------------------------------------
#           functions
# ------------------------------------

function get_metabase_releases() {
	curl --silent "${API_GITHUB_METABASE_RELEASES}"| grep tag_name | sort -rn | grep -oE 'v[^"]+'
}
function check_if_package_exists() {
	VERSION="$1"
	curl -I --fail --silent "${REPOSITORY_METABASE_DOMAIN}/${VERSION}/metabase.jar" > /dev/null \
		&& echo "OK" \
		|| { \
			echo "${VERSION} NOT FOUND"; \
			exit; \
		}
}
function continue_or_exit() {
	MESSAGE="$*"
	read -p "-- Continue ${MESSAGE} ? [y/N] " answer
	if [[ ! "$answer" =~ ^(Y|y|Yes|YES|Oui)$ ]]; then
		echo "(Abort)"
		exit 1
	fi
}


# ------------------------------------
#         fetch informations
# ------------------------------------

echo "# Current version of metabase in clever-cloud config: "
clever config-provider get ${CONFIG_PROVIDER_METABASE_VERSION_ID_ANSSIDEMO}
clever config-provider get ${CONFIG_PROVIDER_METABASE_VERSION_ID_ANSSI}

echo "# Latest version of metabase: "
get_metabase_releases | head -n10

# manual version
VERSION="$1"
# auto version
if [ -z "${VERSION}" ]; then
	echo "# Get latest version (automode)"
    VERSION=$(get_metabase_releases | head -n1)
fi
echo "# Using metabase version: ${VERSION}"

echo -ne "# Checking if ${VERSION} exists: "
check_if_package_exists ${VERSION}


# ------------------------------------
#          upgrade env var
# ------------------------------------

continue_or_exit "Upgrade ANSSI-DEMO (setenv)"
clever config-provider set ${CONFIG_PROVIDER_METABASE_VERSION_ID_ANSSIDEMO} \
    CC_PRE_BUILD_HOOK "rm -f ./metabase.jar && wget --quiet -O metabase.jar ${REPOSITORY_METABASE_DOMAIN}/${VERSION}/metabase.jar"

continue_or_exit "Upgrade ANSSI (setenv)"
clever config-provider set ${CONFIG_PROVIDER_METABASE_VERSION_ID_ANSSI} \
    CC_PRE_BUILD_HOOK "rm -f ./metabase.jar && wget --quiet -O metabase.jar ${REPOSITORY_METABASE_DOMAIN}/${VERSION}/metabase.jar"
