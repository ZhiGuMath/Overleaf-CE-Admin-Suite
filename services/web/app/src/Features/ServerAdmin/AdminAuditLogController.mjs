import { expressify } from '@overleaf/promise-utils'
import AdminAuditLogHandler from './AdminAuditLogHandler.mjs'

async function index(req, res) {
  const result = await AdminAuditLogHandler.promises.getEntries({
    userEmail: req.query.userEmail,
    operation: req.query.operation,
    page: req.query.page,
    limit: req.query.limit,
  })
  res.render('admin/audit-log', {
    title: 'Audit Log',
    ...result,
    userEmail: (req.query.userEmail || '').trim(),
    operation: (req.query.operation || '').trim(),
    totalPages: Math.max(Math.ceil(result.total / result.limit), 1),
  })
}

export default { index: expressify(index) }
