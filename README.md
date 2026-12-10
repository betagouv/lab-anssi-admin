This is a mono-repo containing several applications, among which:

- export_backup
- make_backup
- scan_antivirus_s3

## How to run tests

Pre-requisite:

- [install bash_unit](https://github.com/bash-unit/bash_unit?tab=readme-ov-file#how-to-install-bash_unit).

```
#> bash_unit */tests/test*
```

`scan_antivirus_s3` is written in TypeScript and has its own tests:

```
#> cd scan_antivirus_s3 && npm install && npm test
```

## Export Backup

`export_backup` deals with two things:

- Exporting Paas generated database backup to external storage
- Backing up S3 to external storage.

## Make Backup

`make_backup` deals with generating database backup on demand. If one need to perform an operation that has the potential to destroy data, one can use this application. It will pg_dump our databases and store it, ciphered, on a private S3 bucket.

## Scan antivirus S3

`scan_antivirus_s3` scans every object of a list of S3 buckets with ClamAV, every night, as a Clever Cloud task. Infected files and scan errors are reported in the logs, sent to a webhook, and make the task exit with a non-zero code. See [its README](scan_antivirus_s3/README.md).
