#!/bin/bash

ORGS="ANSSI ANSSI-DEMO"
COMMAND="unzip -p app_*/metabase.jar version.properties | grep tag="

for ORG in $ORGS; do
    clever applications list -o $ORG | grep app_ | awk '{ print $1" "$2 }' | while read appid appname; do 
		if grep -q "journal" <<< "${appname}"; then
			echo "- [$ORG] $appname"
			clever ssh ${CC_SSH_OPTIONS} --app ${appname} -c "${COMMAND}" 2>&1 | grep tag=
		fi
    done
done
