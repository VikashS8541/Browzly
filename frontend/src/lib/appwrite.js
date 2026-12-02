import { Client, Account, TablesDB, Permission, Role, ID } from 'appwrite'

const endpoint = import.meta.env.VITE_APPWRITE_ENDPOINT
const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID

/** False when the .env values are missing; auth screens show a clear setup message instead of failing obscurely. */
export const appwriteConfigured = Boolean(endpoint && projectId)

const client = new Client()
if (appwriteConfigured) client.setEndpoint(endpoint).setProject(projectId)

export const account = new Account(client)
export const tablesDB = new TablesDB(client)
export const DATABASE_ID = 'browzly'
export { Permission, Role, ID }
