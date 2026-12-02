/**
 * Authenticate a request from `Authorization: Bearer <appwrite jwt>`.
 * Sets `req.user` ({ id, email, name }). `verify` is injectable so tests need no Appwrite.
 */
function createRequireAuth(verify) {
  return async function requireAuth(req, res, next) {
    const header = req.get('authorization') || ''
    const [scheme, token] = header.split(' ')
    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ error: 'Authentication required' })
    }
    try {
      req.user = await verify(token)
      next()
    } catch (err) {
      res.status(err.status || 401).json({ error: err.message })
    }
  }
}

module.exports = { createRequireAuth }
