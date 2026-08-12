#!/bin/sh
set -eu

BACKUP_ROOT=${OVERLEAF_BACKUP_ROOT:-/opt/overleaf-backups}
DATA_ROOT=/opt/overleaf-data
DEPLOY_ROOT=/opt/overleaf-deploy
LOCK_DIR=/run/overleaf-ce-backup-runner.lock

mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  exit 0
fi
trap 'rm -rf "$LOCK_DIR"' EXIT INT TERM

mongo_eval() {
  docker exec mongo mongosh --quiet sharelatex --eval "$1"
}

mongo_eval 'const s=db.ce_backup_schedules.findOne({enabled:true,nextRunAt:{$lte:new Date()}}); if(s){db.ce_backup_jobs.insertOne({operation:"backup",destination:s.destination,status:"pending",requestedBy:s.updatedBy,createdAt:new Date(),updatedAt:new Date()}); db.ce_backup_schedules.updateOne({_id:s._id},{$set:{nextRunAt:new Date(Date.now()+s.intervalHours*60*60*1000)}})}' >/dev/null

claim=$(mongo_eval 'const job=db.ce_backup_jobs.findOneAndUpdate({status:"pending"},{$set:{status:"running",startedAt:new Date()}},{sort:{createdAt:1},returnDocument:"after"}); if(job) print(JSON.stringify({_id:job._id.toString(),operation:job.operation,destination:job.destination,backupJobId:job.backupJobId&&job.backupJobId.toString()}))' | tail -n 1)
[ -n "$claim" ] || exit 0

job_id=$(printf '%s' "$claim" | sed -n 's/.*"_id":"\([^"]*\)".*/\1/p')
operation=$(printf '%s' "$claim" | sed -n 's/.*"operation":"\([^"]*\)".*/\1/p')
destination=$(printf '%s' "$claim" | sed -n 's/.*"destination":"\([^"]*\)".*/\1/p')
source_id=$(printf '%s' "$claim" | sed -n 's/.*"backupJobId":"\([^"]*\)".*/\1/p')

complete_job() {
  status=$1
  archive_name=$2
  size_bytes=$3
  checksum=$4
  manifest_json=$5
  error_message=$6
  escaped_error=$(printf '%s' "$error_message" | sed 's/["\\]/\\&/g')
  mongo_eval "db.ce_backup_jobs.updateOne({_id:ObjectId('$job_id')},{\$set:{status:'$status',completedAt:new Date(),archiveName:'$archive_name',sizeBytes:NumberLong('$size_bytes'),checksum:'$checksum',manifest:$manifest_json,error:'$escaped_error'}})" >/dev/null
}

find_source_archive() {
  mongo_eval "const j=db.ce_backup_jobs.findOne({_id:ObjectId('$source_id'),status:'completed'}); if(j&&j.archiveName) print(j.archiveName)" | tail -n 1
}

run_backup() {
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  work="$BACKUP_ROOT/.work-$job_id"
  archive="overleaf-ce-$stamp-$job_id.tar.gz"
  archive_path="$BACKUP_ROOT/$archive"
  rm -rf "$work"
  mkdir -p "$work/mongo" "$work/redis" "$work/config"

  docker exec mongo mongodump --archive --gzip --db sharelatex > "$work/mongo/sharelatex.archive.gz"
  docker exec redis redis-cli SAVE >/dev/null
  cp "$DATA_ROOT/redis/dump.rdb" "$work/redis/dump.rdb"
  cp "$DEPLOY_ROOT/docker-compose.yml" "$work/config/docker-compose.yml"
  cp "$DEPLOY_ROOT/deployment-manifest.env" "$work/config/deployment-manifest.env"
  cp "$DEPLOY_ROOT/overleaf.env" "$work/config/overleaf.env"
  chmod 600 "$work/config/overleaf.env"
  tar -C "$DATA_ROOT/sharelatex" -czf "$work/sharelatex-data.tar.gz" data
  created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  printf '{"version":1,"createdAt":"%s","includes":["mongo","redis","sharelatex-data","deployment-config"],"destination":"%s"}\n' "$created_at" "$destination" > "$work/manifest.json"
  (cd "$work" && sha256sum mongo/sharelatex.archive.gz redis/dump.rdb sharelatex-data.tar.gz config/docker-compose.yml config/deployment-manifest.env config/overleaf.env > checksums.sha256)
  tar -C "$work" -czf "$archive_path" .
  checksum=$(sha256sum "$archive_path" | cut -d' ' -f1)
  size=$(stat -c %s "$archive_path")
  manifest=$(cat "$work/manifest.json")
  rm -rf "$work"

  if [ "$destination" = s3 ]; then
    if [ -z "${OVERLEAF_BACKUP_S3_URI:-}" ]; then
      complete_job failed "$archive" "$size" "$checksum" "$manifest" 'S3 destination is not configured on the runner'
      return
    fi
    if ! command -v aws >/dev/null 2>&1; then
      complete_job failed "$archive" "$size" "$checksum" "$manifest" 'AWS CLI is not installed on the runner'
      return
    fi
    aws s3 cp "$archive_path" "$OVERLEAF_BACKUP_S3_URI/$archive"
  fi
  complete_job completed "$archive" "$size" "$checksum" "$manifest" ''

  retention=$(mongo_eval 'const s=db.ce_backup_schedules.findOne({}); print(s&&s.retentionCount?s.retentionCount:7)' | tail -n 1)
  case "$retention" in ''|*[!0-9]*) retention=7 ;; esac
  ls -1t "$BACKUP_ROOT"/overleaf-ce-*.tar.gz 2>/dev/null | tail -n "+$((retention + 1))" | xargs -r rm -f
}

run_verify() {
  archive=$(find_source_archive)
  [ -n "$archive" ] || { complete_job failed '' 0 '' '{}' 'Source backup is unavailable'; return; }
  archive_path="$BACKUP_ROOT/$archive"
  [ -f "$archive_path" ] || { complete_job failed "$archive" 0 '' '{}' 'Local backup archive is missing'; return; }
  work="$BACKUP_ROOT/.verify-$job_id"
  rm -rf "$work" && mkdir -p "$work"
  tar -C "$work" -xzf "$archive_path"
  (cd "$work" && sha256sum -c checksums.sha256 >/dev/null)
  checksum=$(sha256sum "$archive_path" | cut -d' ' -f1)
  size=$(stat -c %s "$archive_path")
  manifest=$(cat "$work/manifest.json")
  rm -rf "$work"
  complete_job completed "$archive" "$size" "$checksum" "$manifest" ''
}

run_recovery_drill() {
  archive=$(find_source_archive)
  [ -n "$archive" ] || { complete_job failed '' 0 '' '{}' 'Source backup is unavailable'; return; }
  archive_path="$BACKUP_ROOT/$archive"
  work="$BACKUP_ROOT/.drill-$job_id"
  rm -rf "$work" && mkdir -p "$work"
  tar -C "$work" -xzf "$archive_path"
  (cd "$work" && sha256sum -c checksums.sha256 >/dev/null)
  docker exec -i mongo mongorestore --archive --gzip --nsFrom='sharelatex.*' --nsTo='sharelatex_recovery_drill.*' --drop < "$work/mongo/sharelatex.archive.gz"
  collections=$(docker exec mongo mongosh --quiet sharelatex_recovery_drill --eval 'print(db.getCollectionNames().length)' | tail -n 1)
  docker exec mongo mongosh --quiet sharelatex_recovery_drill --eval 'db.dropDatabase()' >/dev/null
  checksum=$(sha256sum "$archive_path" | cut -d' ' -f1)
  size=$(stat -c %s "$archive_path")
  manifest=$(cat "$work/manifest.json" | sed "s/}$/,"'"'drillCollections'"'":$collections}/")
  rm -rf "$work"
  complete_job completed "$archive" "$size" "$checksum" "$manifest" ''
}

run_restore_plan() {
  archive=$(find_source_archive)
  [ -n "$archive" ] || { complete_job failed '' 0 '' '{}' 'Source backup is unavailable'; return; }
  manifest="{\"requiresMaintenanceMode\":true,\"sourceArchive\":\"$archive\",\"steps\":[\"stop sharelatex\",\"restore Mongo\",\"restore Redis\",\"restore Overleaf data\",\"start services\",\"run health checks\"]}"
  complete_job planned "$archive" 0 '' "$manifest" ''
}

if ! case "$operation" in
  backup) run_backup ;;
  verify) run_verify ;;
  recovery-drill) run_recovery_drill ;;
  restore-plan) run_restore_plan ;;
  *) complete_job failed '' 0 '' '{}' 'Unsupported job operation' ;;
esac; then
  complete_job failed '' 0 '' '{}' 'Backup runner failed'
  exit 1
fi
