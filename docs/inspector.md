# Live inspector and CSS playground (Phase 6)

An inspector session is one real Playwright page (Chromium, Firefox or WebKit) kept open on the Browzly server for you. The browser shows you
screenshots of it; you click an element, read its DOM position and computed styles, resize the viewport, and inject CSS to try changes.
The website itself is never modified: injected CSS lives only in your session's page.

## API (all require `Authorization: Bearer <Appwrite JWT>`; base `/api/inspector/sessions`)

| Request | Result |
| --- | --- |
| `POST /` `{url, engine, viewport}` | Opens a session (replaces your previous one). Returns session info and a full-page screenshot. |
| `GET /:id` | Session info; also extends the idle timer. |
| `POST /:id/screenshot` | Fresh screenshot. |
| `GET /:id/dom` | Compact DOM tree (max 2,500 elements, depth 40; `script`, `style`, `meta`, `link`, `template` omitted). |
| `POST /:id/pick` `{x,y}` | Element at a page coordinate, with computed styles. |
| `POST /:id/element` `{path}` | Element by path (child indexes from `<html>`): attributes, text, rect, box model, all computed styles, selector. |
| `POST /:id/css` `{css}` | Replaces the tool's single injected `<style>`; returns the rule count the browser accepted plus a new screenshot. Empty string resets. Max 100 KB. |
| `POST /:id/viewport` `{width,height}` | Resizes (200 to 4000) so the page's media queries re-run. |
| `DELETE /:id` | Closes the session. |

Screenshots are full-page, capped at 12,000 px tall (the response says when it was cut).

## Security model

- **No arbitrary code runs.** The server evaluates a fixed set of read-only inspection functions plus the single CSS injection; user input is
  only ever passed as data (a CSS string, numbers, an array of integers). Request bodies are schema-validated.
- **Same SSRF protection as test runs** (`createGuardedContext`): the entry URL, every request, every redirect hop and every WebSocket are
  validated before the browser may follow them, so injected CSS such as `background: url(http://127.0.0.1/...)` is blocked and listed under
  "blocked by Browzly". Pop-ups are closed, dialogs dismissed, downloads and service workers disabled.
- **Ownership:** session ids are 128-bit random. Another user's id (or a missing one) returns the same 404.
- **Resources:** 1 session per user, 2 per server (`INSPECTOR_MAX_SESSIONS`), 5 minutes idle timeout, 20 minutes hard lifetime, one operation at
  a time per session, 10 session opens per minute per user (refused URLs do not count), 240 operations per minute per user. A context that does
  not close in 5 seconds causes that engine to be restarted.

## Known limits (honest)

- The preview is a screenshot of the real page, not a streamed live view: there is no hover, scrolling or typing inside the preview, and clicks
  select elements instead of navigating. Use Refresh after the page changes on its own (animations, timers).
- Computed styles are shown, but which stylesheet rule produced a value (the "matched rules" list) is not.
- The DOM tree does not enter shadow roots or cross-origin iframes, and is capped at 2,500 elements.
- The "Before" view is only available at the viewport it was captured in; resetting the CSS captures a fresh baseline.
- Sessions are in memory: a backend restart ends them (the UI explains this and returns to the open form).
- Selected element boxes use the element's bounding rectangle (rotated/transformed elements are approximated by their bounds).
