#!/bin/sh
# Creates the Prism buckets in MinIO and makes sure none of them allows
# anonymous access: files are only ever served through signed URLs.
# Safe to run again: existing buckets are kept as they are.
set -eu

mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null

for bucket in $BUCKETS; do
  mc mb --ignore-existing "local/$bucket"
  mc anonymous set none "local/$bucket"
done

echo "MinIO buckets ready: $BUCKETS"
