import '@testing-library/jest-dom/vitest'

// jsdom has no matchMedia; individual tests override this when they need specific matches.
window.matchMedia ??= (query) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})

// jsdom does not implement the <dialog> modal API.
HTMLDialogElement.prototype.showModal ??= function showModal() {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close ??= function close() {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}
