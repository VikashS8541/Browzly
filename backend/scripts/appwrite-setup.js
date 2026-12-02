// Usage: npm run appwrite:setup   (idempotent; never prints secrets)
const { createAdminClient } = require('../src/appwrite/admin')
const { runSetup } = require('../src/appwrite/setup')

runSetup(createAdminClient())
  .then(() => console.log('\nAppwrite setup complete.'))
  .catch((err) => {
    console.error(`\nAppwrite setup failed: ${err.message}`)
    if (err.code) console.error(`Appwrite response code: ${err.code} (${err.type || 'unknown type'})`)
    process.exit(1)
  })
