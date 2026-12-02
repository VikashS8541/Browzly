import { engineLabel } from '../../lib/catalog'

export const engineName = (id) => engineLabel(id)

/** Pass/fail wording for a comparison against the user's allowed difference. */
export function verdict(diffPercent, tolerance) {
  if (diffPercent === 0) return { tone: 'success', label: 'Identical' }
  if (diffPercent <= tolerance) return { tone: 'success', label: 'Within tolerance' }
  return { tone: diffPercent > tolerance * 4 && diffPercent > 2 ? 'danger' : 'warning', label: 'Differs' }
}
