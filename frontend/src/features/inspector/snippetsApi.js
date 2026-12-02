import { Query } from '../../lib/appwrite'
import { createRow, deleteRow, listRows, updateRow } from '../../lib/db'

export const MAX_SNIPPET_CSS = 20000
export const MAX_SNIPPET_NAME = 120

/** Saved CSS experiments for the current user, newest first. */
export const listSnippets = (userId) =>
  listRows('css_snippets', [Query.equal('userId', userId), Query.orderDesc('$updatedAt'), Query.limit(100)]).then((r) => r.rows)

export const createSnippet = ({ userId, name, css, projectId }) =>
  createRow('css_snippets', userId, { name: name.trim().slice(0, MAX_SNIPPET_NAME), css, enabled: true, ...(projectId ? { projectId } : {}) })

export const updateSnippet = (id, { name, css }) => updateRow('css_snippets', id, { name: name.trim().slice(0, MAX_SNIPPET_NAME), css })

export const deleteSnippet = (id) => deleteRow('css_snippets', id)
