import Path from 'node:path'

const SOURCE_ARCHIVE = '/var/lib/overleaf/source/overleaf-custom-source.tar.gz'

function download(req, res, next) {
  res.download(
    Path.resolve(SOURCE_ARCHIVE),
    'overleaf-custom-source.tar.gz',
    error => {
      if (error && !res.headersSent) next(error)
    }
  )
}

export default { download }