/**
 * Lets sign-out close the live-update connection without importing the Socket.IO client.
 * lib/socket.js registers its closer when (and only when) it is loaded, so users who never ran a test
 * never download the socket code just to close a connection that does not exist.
 */
let closer = null

export function registerRealtimeCloser(fn) {
  closer = fn
}

/** Best-effort: closing the connection must never stop a sign-out. */
export function closeRealtime() {
  try {
    closer?.()
  } catch {
    /* the connection is going away anyway */
  }
}
