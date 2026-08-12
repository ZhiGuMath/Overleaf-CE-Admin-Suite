import { expressify } from '@overleaf/promise-utils'
import { Parser as CSVParser } from 'json2csv'
import AdminBulkJobManager from './AdminBulkJobManager.mjs'
import SessionManager from '../Authentication/SessionManager.mjs'
import { csvAttachment } from '../../infrastructure/Response.mjs'
import { parseReq, z } from '../../infrastructure/Validation.mjs'

const jobSchema = z.object({
  params: z.object({ jobId: z.string().min(1).max(200) }),
})

async function show(req, res) {
  parseReq(req, jobSchema)
  const initiatorId = SessionManager.getLoggedInUserId(req.session)
  const job = await AdminBulkJobManager.promises.getJob(
    req.params.jobId,
    initiatorId
  )
  res.render('admin/bulk-job', {
    title: 'Bulk Operation Status',
    job: await AdminBulkJobManager.promises.describeJob(job),
  })
}

async function retry(req, res) {
  parseReq(req, jobSchema)
  const initiatorId = SessionManager.getLoggedInUserId(req.session)
  const job = await AdminBulkJobManager.promises.retryJob(
    req.params.jobId,
    initiatorId
  )
  res.redirect(`/admin/bulk-jobs/${job.id}`)
}

async function exportResults(req, res) {
  parseReq(req, jobSchema)
  const initiatorId = SessionManager.getLoggedInUserId(req.session)
  const job = await AdminBulkJobManager.promises.getJob(
    req.params.jobId,
    initiatorId
  )
  const description = await AdminBulkJobManager.promises.describeJob(job)
  if (!description.result?.results) {
    csvAttachment(res, '', `bulk-job-${job.id}.csv`)
    return
  }
  csvAttachment(
    res,
    new CSVParser().parse(description.result.results),
    `bulk-job-${job.id}.csv`
  )
}

export default {
  show: expressify(show),
  retry: expressify(retry),
  exportResults: expressify(exportResults),
}