import { io } from 'socket.io-client'
import { API_URL, getAuthToken } from './api'

let socket = null

/** One shared realtime connection. It authenticates with the user's Appwrite JWT and only ever receives job updates. */
export function getSocket() {
  if (!socket) {
    socket = io(API_URL, {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      auth: (cb) => getAuthToken().then((token) => cb({ token })).catch(() => cb({})),
    })
  }
  if (!socket.connected && !socket.active) socket.connect()
  return socket
}

/** Called on sign-out so the next user never inherits a connection. */
export function closeSocket() {
  if (socket) {
    socket.close()
    socket = null
  }
}
