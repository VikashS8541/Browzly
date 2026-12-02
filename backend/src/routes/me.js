const { Router } = require('express')

const router = Router()

/** Returns the authenticated user, as verified server-side. */
router.get('/', (req, res) => {
  res.json({ user: req.user })
})

module.exports = router
