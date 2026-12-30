export function isBackForwardNavigation() {
  if (typeof performance === 'undefined') return false

  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  return navigation?.type === 'back_forward'
}
