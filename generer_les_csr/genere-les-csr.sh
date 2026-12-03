#!/usr/bin/env bash

#openssl req -new -config monservicesecurise.ini -keyout monservicesecurise.key -out monservicesecurise.csr
#openssl req -new -config messervicescyber.ini -keyout messervicescyber.key -out messervicescyber.csr
#openssl req -new -config demainspecialistecyber.ini -keyout demainspecialistecyber.key -out demainspecialistecyber.csr
#openssl req -new -config monaidecyber.ini -keyout monaidecyber.key -out monaidecyber.csr
#openssl req -new -config mesquestionscyber.ini -keyout mesquestionscyber.key -out mesquestionscyber.csr
openssl req -new -config api.monservicesecurise.ini -keyout api.monservicesecurise.key -out api.monservicesecurise.csr

