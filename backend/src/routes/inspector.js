const { Router } = require('express')
const { z } = require('zod')
const { createRateLimit } = require('../middleware/rateLimit')
const { MAX_URL_LENGTH } = require('../security/urlGuard')
const { ENGINE_IDS } = require('../browser/engines')
const { MAX_CSS_BYTES } = require('../inspector/manager')

const viewport = z.object({ width: z.number().int().min(200).max(4000), height: z.number().int().min(200).max(4000) })
const openSchema = z.object({ url: z.string().max(MAX_URL_LENGTH), engine: z.enum(ENGINE_IDS), viewport })
const pointSchema = z.object({ x: z.number().min(0).max(100000), y: z.number().min(0).max(100000) })
const pathSchema = z.object({ path: z.array(z.number().int().min(0).max(100000)).max(80) })
const cssSchema = z.object({ css: z.string().max(MAX_CSS_BYTES) })
const idSchema = z.string().regex(/^[a-f0-9]{32}$/)

/** Live Inspector API. `manager` is injectable so route tests need no real browser. */
function createInspectorRouter(manager) {
  const router = Router()
  const user = (req) => req.user?.id || req.ip
  const openLimit = createRateLimit({ points: 10, durationSec: 60, key: user })
  const opLimit = createRateLimit({ points: 240, durationSec: 60, key: user })

  const wrap = (fn) => async (req, res, next) => {
    try {
      await fn(req, res)
    } catch (err) {
      if (err.status && err.code) return res.status(err.status === 400 ? 422 : err.status).json({ error: err.message, code: err.code })
      next(err)
    }
  }
  const parse = (schema, data, res) => {
    const r = schema.safeParse(data)
    if (!r.success) {
      res.status(400).json({ error: 'Invalid request' })
      return null
    }
    return r.data
  }
  const sid = (req, res) => {
    const r = idSchema.safeParse(req.params.id)
    if (!r.success) {
      res.status(404).json({ error: 'Inspector session not found or expired', code: 'not_found' })
      return null
    }
    return r.data
  }

  router.post('/sessions', wrap(async (req, res) => {
    const body = parse(openSchema, req.body, res)
    if (!body) return
    await manager.validate(body.url) // refused URLs cost nothing, so they do not use the open budget
    if (!(await new Promise((resolve) => { Promise.resolve(openLimit(req, res, () => resolve(true))).then(() => resolve(false)) }))) return
    res.status(201).json(await manager.open({ userId: user(req), ...body }))
  }))

  router.use('/sessions/:id', opLimit)
  router.get('/sessions/:id', wrap(async (req, res) => {
    const id = sid(req, res)
    if (id) res.json(await manager.info(id, user(req)))
  }))
  router.post('/sessions/:id/screenshot', wrap(async (req, res) => {
    const id = sid(req, res)
    if (id) res.json(await manager.screenshot(id, user(req)))
  }))
  router.get('/sessions/:id/dom', wrap(async (req, res) => {
    const id = sid(req, res)
    if (id) res.json(await manager.dom(id, user(req)))
  }))
  router.post('/sessions/:id/pick', wrap(async (req, res) => {
    const id = sid(req, res)
    const body = id && parse(pointSchema, req.body, res)
    if (body) res.json(await manager.pick(id, user(req), body))
  }))
  router.post('/sessions/:id/element', wrap(async (req, res) => {
    const id = sid(req, res)
    const body = id && parse(pathSchema, req.body, res)
    if (body) res.json(await manager.element(id, user(req), body.path))
  }))
  router.post('/sessions/:id/css', wrap(async (req, res) => {
    const id = sid(req, res)
    const body = id && parse(cssSchema, req.body, res)
    if (body) res.json(await manager.css(id, user(req), body.css))
  }))
  router.post('/sessions/:id/viewport', wrap(async (req, res) => {
    const id = sid(req, res)
    const body = id && parse(viewport, req.body, res)
    if (body) res.json(await manager.viewport(id, user(req), body))
  }))
  router.delete('/sessions/:id', wrap(async (req, res) => {
    const id = sid(req, res)
    if (!id) return
    await manager.close(id, user(req))
    res.status(204).end()
  }))

  return router
}

module.exports = { createInspectorRouter }
