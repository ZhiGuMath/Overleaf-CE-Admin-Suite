#!/bin/sh
set -eu

DEPLOY_ROOT=/opt/overleaf-deploy
MANIFEST=$DEPLOY_ROOT/deployment-manifest.env
LOCK_DIR=/run/overleaf-ce-system-runner.lock

if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  exit 0
fi
trap 'rm -rf "$LOCK_DIR"' EXIT INT TERM

mongo_eval() {
  docker exec mongo mongosh --quiet sharelatex --eval "$1"
}

claim=$(mongo_eval 'const job=db.ce_system_jobs.findOneAndUpdate({status:"pending"},{$set:{status:"running",startedAt:new Date()}},{sort:{createdAt:1},returnDocument:"after"}); if(job) print(JSON.stringify({_id:job._id.toString(),operation:job.operation,service:job.service||""}))' | tail -n 1)
[ -n "$claim" ] || exit 0

job_id=$(printf '%s' "$claim" | sed -n 's/.*"_id":"\([^"]*\)".*/\1/p')
operation=$(printf '%s' "$claim" | sed -n 's/.*"operation":"\([^"]*\)".*/\1/p')
service=$(printf '%s' "$claim" | sed -n 's/.*"service":"\([^"]*\)".*/\1/p')

complete_job() {
  status=$1
  summary=$2
  error_message=$3
  docker exec \
    -e CE_JOB_ID="$job_id" \
    -e CE_JOB_STATUS="$status" \
    -e CE_JOB_SUMMARY="$summary" \
    -e CE_JOB_ERROR="$error_message" \
    mongo mongosh --quiet sharelatex --eval 'db.ce_system_jobs.updateOne({_id:ObjectId(process.env.CE_JOB_ID)},{$set:{status:process.env.CE_JOB_STATUS,completedAt:new Date(),result:{summary:process.env.CE_JOB_SUMMARY},error:process.env.CE_JOB_ERROR}})' >/dev/null
}

service_is_allowed() {
  case "$1" in
    ''|sharelatex|mongo|redis|clsi|real-time|history) return 0 ;;
    *) return 1 ;;
  esac
}

run_telemetry() {
  summary=$(docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} memory={{.MemUsage}} network={{.NetIO}}' sharelatex mongo redis | tr '\n' ';' | cut -c1-1800)
  complete_job completed "$summary" ''
}

run_logs() {
  service_is_allowed "$service" || { complete_job failed '' 'Unsupported service'; return; }
  targets=$service
  [ -n "$targets" ] || targets='sharelatex mongo redis'
  summary=''
  for target in $targets; do
    case "$target" in
      sharelatex|mongo|redis)
        lines=$(docker logs --since 15m --tail 80 "$target" 2>&1 \
          | sed -E 's/(password|passwd|token|secret|authorization|cookie|session)([=: ]+)[^ ,;]+/\1\2[REDACTED]/Ig' \
          | tr '\n' ' ' | cut -c1-500)
        summary="$summary$target: $lines; "
        ;;
      *) summary="$summary$target: logs unavailable through this runner; " ;;
    esac
  done
  complete_job completed "$(printf '%s' "$summary" | cut -c1-1800)" ''
}

health_check() {
  docker inspect -f '{{.State.Running}} {{.RestartCount}}' sharelatex mongo redis
  docker exec sharelatex curl -fsS --max-time 10 http://127.0.0.1:4000/login >/dev/null
  docker exec mongo mongosh --quiet sharelatex --eval 'db.runCommand({ping:1}).ok' | tail -n 1 | grep -q '^1$'
  docker exec redis redis-cli ping | grep -q '^PONG$'
}

run_health_check() {
  output=$(health_check | tr '\n' ';' | cut -c1-1800)
  complete_job completed "Health checks passed: $output" ''
}

maintenance_is_active() {
  mongo_eval 'const s=db.ce_system_settings.findOne({key:"singleton"}); const m=s&&s.maintenance; const now=new Date(); print(Boolean(m&&m.enabled&&(!m.startsAt||m.startsAt<=now)&&(!m.endsAt||m.endsAt>now)))' | tail -n 1 | grep -q '^true$'
}

recent_verified_backup_exists() {
  mongo_eval 'print(Boolean(db.ce_backup_jobs.findOne({operation:"verify",status:"completed",completedAt:{$gte:new Date(Date.now()-48*60*60*1000)}})))' | tail -n 1 | grep -q '^true$'
}

run_rollback() {
  [ -f "$MANIFEST" ] || { complete_job failed '' 'Deployment manifest is unavailable'; return; }
  maintenance_is_active || { complete_job failed '' 'Active maintenance mode is required'; return; }
  recent_verified_backup_exists || { complete_job failed '' 'A verified backup from the last 48 hours is required'; return; }
  rollback_tag=$(sed -n 's/^OVERLEAF_ROLLBACK_TAG=//p' "$MANIFEST" | tail -n 1)
  current_tag=$(sed -n 's/^OVERLEAF_IMAGE_TAG=//p' "$MANIFEST" | tail -n 1)
  case "$rollback_tag" in
    overleaf-custom-ce:phase[0-9]*-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]) ;;
    *) complete_job failed '' 'Recorded rollback image is not an immutable phase tag'; return ;;
  esac
  docker image inspect "$rollback_tag" >/dev/null
  docker tag "$rollback_tag" overleaf-custom-ce:phase2
  (cd "$DEPLOY_ROOT" && docker compose up -d --no-deps --force-recreate sharelatex)
  health_check >/dev/null
  image_id=$(docker image inspect -f '{{.Id}}' "$rollback_tag")
  deployed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  cat > "$MANIFEST" <<EOF
OVERLEAF_CUSTOM_PHASE=rollback
OVERLEAF_BASELINE=28ad3b03b71cb4311decdcb55c36b33ec10d72db
OVERLEAF_IMAGE_TAG=$rollback_tag
OVERLEAF_IMAGE_ID=$image_id
OVERLEAF_ROLLBACK_TAG=$current_tag
DEPLOYED_AT=$deployed_at
EOF
  chmod 600 "$MANIFEST"
  complete_job completed "Rolled back to recorded image $rollback_tag and passed health checks" ''
}

if ! case "$operation" in
  telemetry) run_telemetry ;;
  logs) run_logs ;;
  health-check) run_health_check ;;
  rollback) run_rollback ;;
  *) complete_job failed '' 'Unsupported system operation' ;;
esac; then
  complete_job failed '' 'System runner failed'
  exit 1
fi