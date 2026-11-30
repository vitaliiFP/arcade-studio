export function notifyObservers(
  listeners: ReadonlySet<() => void>,
  onError: (error: unknown) => void = (error) => console.error('Arcade Studio observer failed', error),
) {
  for (const listener of [...listeners]) {
    try { listener(); }
    catch (error) {
      try { onError(error); } catch { /* Reporting must not interrupt other observers. */ }
    }
  }
}
