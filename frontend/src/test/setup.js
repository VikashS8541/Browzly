import '@testing-library/jest-dom/vitest'

// jsdom has no matchMedia; individual tests override this when they need specific matches.
window.matchMedia ??= (query) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})
