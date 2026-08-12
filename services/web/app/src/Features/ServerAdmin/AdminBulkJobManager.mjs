import crypto from 'node:crypto'
import Queue from 'bull'
import Settings from '@overleaf/settings'
import { addConnectionDrainer } from '../../infrastructure/GracefulShutdown.mjs'
import Errors from '../Errors/Errors.js'
import AdminProjectHandler from './AdminProjectHandler.mjs'
import AdminUserHandler from './AdminUserHandler.mjs'

const QUEUE_NAME = 'ce-admin-bulk-jobs'
const { key_schema: _keySchema, ...redisOptions } = Settings.redis.web
let queue
let workerStarted = false

function getQueue() {
  if (!queue) {
    queue = new Queue(QUEUE_NAME, {
      redis: redisOptions,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    })
    addConnectionDrainer(QUEUE_NAME, async () => {
      await queue.close()
    })
  }
  return queue
}

function auditLogFromJob(job) {
  return {
    initiatorId: job.data.initiatorId,
    ip: job.data.ip,
    info: { adminAction: true, bulkJobId: String(job.id) },
  }
}

function startWorker() {
  if (workerStarted || !Settings.enabledServices.includes('web')) return
  workerStarted = true
  getQueue().process(1, async job => {
    await job.progress(10)
    let result
    if (job.data.type === 'users') {
      result = await AdminUserHandler.promises.bulkUpdateUsers(
        job.data.targetIds,
        job.data.action,
        auditLogFromJob(job),
        {
          continueOnError: true,
          onProgress: progress => job.progress(progress),
        }
      )
    } else if (job.data.type === 'projects') {
      result = await AdminProjectHandler.promises.bulkUpdateProjects(
        job.data.targetIds,
        job.data.action,
        auditLogFromJob(job),
        {
          ...job.data.options,
          continueOnError: true,
          onProgress: progress => job.progress(progress),
        }
      )
    } else {
      throw new Errors.InvalidError('Unknown bulk job type')
    }
    await job.progress(100)
    return result
  })
}

async function addJob({
  type,
  action,
  targetIds,
  initiatorId,
  ip,
  operationId = crypto.randomUUID(),
  options = {},
}) {
  return await getQueue().add(
    {
      type,
      action,
      targetIds: targetIds.map(String),
      initiatorId,
      ip,
      operationId,
      options,
    },
    { jobId: `${type}-${initiatorId}-${operationId}` }
  )
}

async function getJob(jobId, initiatorId) {
  const job = await getQueue().getJob(jobId)
  if (!job) throw new Errors.NotFoundError('Bulk job not found')
  if (String(job.data.initiatorId) !== String(initiatorId)) {
    throw new Errors.ForbiddenError('Bulk job belongs to another administrator')
  }
  return job
}

async function describeJob(job) {
  return {
    id: job.id,
    type: job.data.type,
    action: job.data.action,
    targetCount: job.data.targetIds.length,
    state: await job.getState(),
    progress: job.progress(),
    result: job.returnvalue,
    failedReason: job.failedReason,
    createdAt: new Date(job.timestamp),
    finishedAt: job.finishedOn ? new Date(job.finishedOn) : undefined,
  }
}

async function retryJob(jobId, initiatorId) {
  const job = await getJob(jobId, initiatorId)
  if ((await job.getState()) !== 'failed') {
    throw new Errors.InvalidError('Only failed jobs can be retried')
  }
  return await addJob({ ...job.data, operationId: crypto.randomUUID() })
}

export default {
  startWorker,
  promises: { addJob, getJob, describeJob, retryJob },
}