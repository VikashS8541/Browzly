const { Router } = require('express')

/** Which runners exist and whether each is actually available right now (measured, not assumed). */
function createRunnersRouter({ registry }) {
  const router = Router()
  router.get('/', async (_req, res, next) => {
    try {
      res.json({ runners: await registry.describe(), default: registry.defaultId })
    } catch (err) {
      next(err)
    }
  })
  return router
}

module.exports = { createRunnersRouter }
