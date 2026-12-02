const { Client, TablesDB, Storage } = require('node-appwrite')
const env = require('../config/env')

/** True when all server-side Appwrite settings are present. */
const isConfigured = () => Boolean(env.APPWRITE_ENDPOINT && env.APPWRITE_PROJECT_ID && env.APPWRITE_API_KEY)

/** Privileged client. Backend only: it carries the API key. */
function createAdminClient() {
  if (!isConfigured()) {
    throw new Error('Appwrite is not configured: set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY in backend/.env')
  }
  const client = new Client()
    .setEndpoint(env.APPWRITE_ENDPOINT)
    .setProject(env.APPWRITE_PROJECT_ID)
    .setKey(env.APPWRITE_API_KEY)
  return { client, tablesDB: new TablesDB(client), storage: new Storage(client) }
}

module.exports = { createAdminClient, isConfigured }
