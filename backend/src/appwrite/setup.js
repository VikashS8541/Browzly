const { Permission, Role } = require('node-appwrite')
const { DATABASE_ID, tables, buckets } = require('./schema')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isNotFound = (e) => e?.code === 404
const isConflict = (e) => e?.code === 409

/** Run `createFn` only when `getFn` reports 404. Returns true if something was created. */
async function ensure(getFn, createFn) {
  try {
    await getFn()
    return false
  } catch (e) {
    if (!isNotFound(e)) throw e
  }
  try {
    await createFn()
    return true
  } catch (e) {
    if (isConflict(e)) return false // created concurrently
    throw e
  }
}

const createColumn = (tablesDB, tableId, c) => {
  const base = { databaseId: DATABASE_ID, tableId, key: c.key, required: c.required }
  const dflt = c.default !== undefined ? { xdefault: c.default } : {}
  const arr = c.array ? { array: true } : {}
  switch (c.type) {
    case 'varchar': return tablesDB.createVarcharColumn({ ...base, size: c.size, ...dflt, ...arr })
    case 'text': return tablesDB.createTextColumn({ ...base, ...dflt, ...arr })
    case 'integer': return tablesDB.createIntegerColumn({ ...base, ...dflt, ...arr })
    case 'float': return tablesDB.createFloatColumn({ ...base, ...dflt, ...arr })
    case 'boolean': return tablesDB.createBooleanColumn({ ...base, ...dflt, ...arr })
    case 'datetime': return tablesDB.createDatetimeColumn({ ...base, ...dflt, ...arr })
    case 'enum': return tablesDB.createEnumColumn({ ...base, elements: c.elements, ...dflt, ...arr })
    default: throw new Error(`Unsupported column type: ${c.type}`)
  }
}

/** Columns and indexes are built asynchronously by Appwrite; wait until they are usable. */
async function waitUntilAvailable(list, tableId, kind, keys, timeoutMs = 120_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const items = (await list())[kind]
    const status = (k) => items.find((i) => i.key === k)?.status
    const failed = keys.filter((k) => status(k) === 'failed')
    if (failed.length) throw new Error(`${tableId}: ${kind} failed to build: ${failed.join(', ')}`)
    if (keys.every((k) => status(k) === 'available')) return
    await sleep(1000)
  }
  throw new Error(`${tableId}: timed out waiting for ${kind} to become available`)
}

async function ensureTable(tablesDB, t, log) {
  const created = await ensure(
    () => tablesDB.getTable({ databaseId: DATABASE_ID, tableId: t.id }),
    () =>
      tablesDB.createTable({
        databaseId: DATABASE_ID,
        tableId: t.id,
        name: t.name,
        permissions: [Permission.create(Role.users())],
        rowSecurity: true,
      }),
  )
  log(`${created ? 'created' : 'exists '} table  ${t.id}`)

  const listCols = () => tablesDB.listColumns({ databaseId: DATABASE_ID, tableId: t.id })
  const existingCols = (await listCols()).columns.map((c) => c.key)
  for (const c of t.columns.filter((c) => !existingCols.includes(c.key))) {
    await createColumn(tablesDB, t.id, c)
    log(`  + column ${t.id}.${c.key}`)
  }
  await waitUntilAvailable(listCols, t.id, 'columns', t.columns.map((c) => c.key))

  const listIdx = () => tablesDB.listIndexes({ databaseId: DATABASE_ID, tableId: t.id })
  const existingIdx = (await listIdx()).indexes.map((i) => i.key)
  for (const i of t.indexes.filter((i) => !existingIdx.includes(i.key))) {
    await tablesDB.createIndex({ databaseId: DATABASE_ID, tableId: t.id, key: i.key, type: i.type, columns: i.columns })
    log(`  + index  ${t.id}.${i.key}`)
  }
  await waitUntilAvailable(listIdx, t.id, 'indexes', t.indexes.map((i) => i.key))
}

// Signed-in users may create files; reading, updating and deleting is granted per file to its owner (fileSecurity).
const BUCKET_PERMISSIONS = [Permission.create(Role.users())]

async function ensureBucket(storage, b, log) {
  const created = await ensure(
    () => storage.getBucket({ bucketId: b.id }),
    () =>
      storage.createBucket({
        bucketId: b.id,
        name: b.name,
        permissions: BUCKET_PERMISSIONS,
        fileSecurity: true,
        maximumFileSize: b.maximumFileSize,
        allowedFileExtensions: b.allowedFileExtensions,
      }),
  )
  log(`${created ? 'created' : 'exists '} bucket ${b.id}`)
  if (!created) {
    // Buckets made by earlier versions had no create permission, so uploads failed with 401. Reconcile it.
    await storage.updateBucket({
      bucketId: b.id,
      name: b.name,
      permissions: BUCKET_PERMISSIONS,
      fileSecurity: true,
      maximumFileSize: b.maximumFileSize,
      allowedFileExtensions: b.allowedFileExtensions,
    })
    log(`updated bucket ${b.id} permissions`)
  }
}

/** Reconcile Appwrite with schema.js. Safe to run repeatedly. */
async function runSetup({ tablesDB, storage }, log = console.log) {
  const dbCreated = await ensure(
    () => tablesDB.get({ databaseId: DATABASE_ID }),
    () => tablesDB.create({ databaseId: DATABASE_ID, name: 'Browzly' }),
  )
  log(`${dbCreated ? 'created' : 'exists '} database ${DATABASE_ID}`)
  for (const t of tables) await ensureTable(tablesDB, t, log)
  for (const b of buckets) await ensureBucket(storage, b, log)
}

module.exports = { runSetup }
