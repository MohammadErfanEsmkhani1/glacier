import { lazy } from 'react'

/**
 * Local allowlist of independently refreshable page sections.
 * Keep the compiled React components in the frontend bundle; the navigation
 * refresh signal selects a known section rather than evaluating remote source.
 */
export const componentRegistry = {
  Visit: lazy(() => import('./components/Visit')),
}

export type ComponentName = keyof typeof componentRegistry
