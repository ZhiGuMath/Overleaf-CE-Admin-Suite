import RedisWrapper from '../../infrastructure/RedisWrapper.mjs'

const rclient = RedisWrapper.client('clsi_recently_compiled')
const ACTIVE_KEY = 'ce:compile-jobs:active'
const RECENT_KEY = 'ce:compile-jobs:recent'
const JOB_TTL_SECONDS = 24 * 60 * 60
const RECENT_LIMIT = 100

function jobKey(jobId) {
  return `ce:compile-job:${jobId}`
}

async function startJob({ jobId, projectId, ownerId, userId, startedAt }) {
  const job = {
    jobId,
    projectId: String(projectId),
    ownerId: String(ownerId),
    userId: userId == null ? null : String(userId),
    startedAt: startedAt.toISOString(),
    status: 'running',
  }
  await Promise.all([
    rclient.set(jobKey(jobId), JSON.stringify(job), 'EX', JOB_TTL_SECONDS),
    rclient.zadd(ACTIVE_KEY, startedAt.getTime(), jobId),
  ])
  return job
}

async function finishJob(jobId, status, finishedAt = new Date()) {
  const key = jobKey(jobId)
  const raw = await rclient.get(key)
  if (!raw) {
    await rclient.zrem(ACTIVE_KEY, jobId)
    return null
  }
  const job = {
    ...JSON.parse(raw),
    status,
    finishedAt: finishedAt.toISOString(),
  }
  job.durationMs = finishedAt.getTime() - new Date(job.startedAt).getTime()
  await Promise.all([
    rclient.set(key, JSON.stringify(job), 'EX', JOB_TTL_SECONDS),
    rclient.zrem(ACTIVE_KEY, jobId),
    rclient.zadd(RECENT_KEY, finishedAt.getTime(), jobId),
  ])
  await rclient.zremrangebyrank(RECENT_KEY, 0, -(RECENT_LIMIT + 1))
  return job
}

async function getJob(jobId) {
  const raw = await rclient.get(jobKey(jobId))
  return raw ? JSON.parse(raw) : null
}

async function getJobs(key, start, stop) {
  const jobIds = await rclient.zrevrange(key, start, stop)
  if (jobIds.length === 0) return []
  const jobs = await rclient.mget(jobIds.map(jobKey))
  return jobs.filter(Boolean).map(JSON.parse)
}

async function getDashboard() {
  const [active, recent] = await Promise.all([
    getJobs(ACTIVE_KEY, 0, -1),
    getJobs(RECENT_KEY, 0, RECENT_LIMIT - 1),
  ])
  return { active, recent }
}

export default {
  promises: {
    finishJob,
    getDashboard,
    getJob,
    startJob,
  },
}