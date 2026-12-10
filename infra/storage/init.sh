#!/bin/sh
set -eu

s3api() {
  aws --endpoint-url "$S3_ENDPOINT" --cli-connect-timeout 2 --cli-read-timeout 2 s3api "$@"
}

attempt=0
until s3api list-buckets >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 20 ]; then
    echo 'S3 storage did not become ready' >&2
    exit 1
  fi
  sleep 1
done

for bucket in auction-private auction-public; do
  if ! s3api head-bucket --bucket "$bucket" >/dev/null 2>&1; then
    s3api create-bucket --bucket "$bucket" >/dev/null
  fi
done

s3api put-bucket-policy --bucket auction-public --policy file:///storage/public-policy.json

seed_object() {
  if ! s3api head-object --bucket "$1" --key "$2" >/dev/null 2>&1; then
    s3api put-object --bucket "$1" --key "$2" --body "$3" --content-type "$4" >/dev/null
  fi
}

seed_object auction-private drafts/sample.txt /storage/sample.txt text/plain
seed_object auction-private claims/sample.txt /storage/sample.txt text/plain
seed_object auction-public photos/sample.png /storage/sample.png image/png
