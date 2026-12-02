const { Server } = require('socket.io')

const MAX_TOKEN_LENGTH = 4096

/**
 * Live job updates over Socket.IO. A socket must present a valid Appwrite JWT in the handshake, joins only its own
 * user room, and can only receive: it has no event handlers for client messages. Connections are capped per user and
 * recycled after `maxAgeMs`, so a token that expired cannot keep a socket open indefinitely.
 */
function attachRealtime(httpServer, { manager, verify, origins, maxPerUser = 5, maxAgeMs = 60 * 60 * 1000 }) {
  const io = new Server(httpServer, {
    cors: { origin: origins, credentials: true },
    maxHttpBufferSize: 10_000,
    serveClient: false,
    transports: ['websocket', 'polling'],
  })
  const counts = new Map()

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_LENGTH) return next(new Error('unauthorized'))
    try {
      const user = await verify(token)
      if ((counts.get(user.id) || 0) >= maxPerUser) return next(new Error('too_many_connections'))
      socket.data.userId = user.id
      next()
    } catch {
      next(new Error('unauthorized'))
    }
  })

  io.on('connection', (socket) => {
    const userId = socket.data.userId
    counts.set(userId, (counts.get(userId) || 0) + 1)
    socket.join(`user:${userId}`)
    const timer = setTimeout(() => socket.disconnect(true), maxAgeMs)
    timer.unref()
    socket.on('disconnect', () => {
      clearTimeout(timer)
      const n = (counts.get(userId) || 1) - 1
      if (n <= 0) counts.delete(userId)
      else counts.set(userId, n)
    })
  })

  const onUpdate = ({ userId, job }) => io.to(`user:${userId}`).emit('job:update', job)
  manager.events.on('update', onUpdate)

  return {
    io,
    close: () => new Promise((resolve) => {
      manager.events.off('update', onUpdate)
      io.close(() => resolve())
    }),
  }
}

module.exports = { attachRealtime }
