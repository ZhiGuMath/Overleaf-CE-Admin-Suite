import Fs from 'node:fs/promises'
import Path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import Settings from '@overleaf/settings'
import CompileManager from './CompileManager.mjs'
import CeCompileJobManager from './CeCompileJobManager.mjs'
import { CeAuditLogEntry } from '../../models/CeAuditLogEntry.mjs'

const execFileAsync = promisify(execFile)
const DATA_ROOT = '/var/lib/overleaf/data'
const CLEANUP_DIRECTORIES = ['compiles', 'output', 'cache']

async function getCommandOutput(command, args = []) {
  try {
    const { stdout } = await execFileAsync(command, args, {
      timeout: 5000,
      maxBuffer: 1024 * 1024,
    })
    return stdout.trim().split('\n')[0]
  } catch {
    return 'Unavailable'
  }
}

async function getTexLiveInfo() {
  const [latexVersion, tlmgrVersion, texmfRoot] = await Promise.all([
    getCommandOutput('latex', ['--version']),
    getCommandOutput('tlmgr', ['--version']),
    getCommandOutput('kpsewhich', ['--var-value=TEXMFROOT']),
  ])
  return {
    latexVersion,
    tlmgrVersion,
    texmfRoot,
    compilers: Settings.safeCompilers || [],
    images: Settings.allowedImageNames || [],
  }
}

async function getDirectorySummary(name) {
  const directory = Path.join(DATA_ROOT, name)
  const entries = await Fs.readdir(directory, { withFileTypes: true }).catch(
    () => []
  )
  return { name, entries: entries.length }
}

async function getDashboard() {
  const [jobs, texLive, cleanupDirectories] = await Promise.all([
    CeCompileJobManager.promises.getDashboard(),
    getTexLiveInfo(),
    Promise.all(CLEANUP_DIRECTORIES.map(getDirectorySummary)),
  ])
  return { ...jobs, texLive, cleanupDirectories }
}

async function stopJob(jobId, auditLog) {
  const job = await CeCompileJobManager.promises.getJob(jobId)
  if (!job || job.status !== 'running') {
    throw new Error('Compile job is no longer running')
  }
  await CompileManager.promises.stopCompile(job.projectId, job.userId)
  await CeCompileJobManager.promises.finishJob(jobId, 'stopped')
  await CeAuditLogEntry.create({
    operation: 'ce-stop-compile',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    projectId: job.projectId,
    userId: job.userId,
    info: { jobId },
  })
}

async function cleanupExpired(ageHours, auditLog) {
  const cutoff = Date.now() - ageHours * 60 * 60 * 1000
  const result = {}
  for (const name of CLEANUP_DIRECTORIES) {
    const directory = Path.join(DATA_ROOT, name)
    const entries = await Fs.readdir(directory, { withFileTypes: true }).catch(
      () => []
    )
    let removed = 0
    for (const entry of entries) {
      const entryPath = Path.join(directory, entry.name)
      const stat = await Fs.stat(entryPath).catch(() => null)
      if (stat && stat.mtimeMs < cutoff) {
        await Fs.rm(entryPath, { force: true, recursive: true })
        removed += 1
      }
    }
    result[name] = removed
  }
  await CeAuditLogEntry.create({
    operation: 'ce-clean-compile-data',
    initiatorId: auditLog.initiatorId,
    ipAddress: auditLog.ipAddress,
    info: { ageHours, removed: result },
  })
  return result
}

export default {
  promises: { cleanupExpired, getDashboard, stopJob },
}