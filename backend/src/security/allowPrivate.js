const env = require('../config/env')

/**
 * Private and loopback targets are a local-development convenience only. Production never allows them,
 * whatever ALLOW_PRIVATE_TARGETS says. Read at call time so tests can change the environment.
 */
const allowPrivateTargets = () => env.ALLOW_PRIVATE_TARGETS && env.NODE_ENV !== 'production'

module.exports = { allowPrivateTargets }
