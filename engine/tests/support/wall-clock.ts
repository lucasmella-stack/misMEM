// Wall-clock budgets for the tests that spawn a process or talk to one over a socket, scaled by
// MISMEM_TEST_SLOWNESS so a shared runner can widen them without touching the numbers: the same
// suite takes 8-17 times longer on the self-hosted agent, where two Node versions build at once.

/**
 * `ms` on a developer machine, scaled on a slow one. Read per call, never cached, so a test can
 * set the variable. Empty, non-numeric, non-positive and infinite values mean a normal machine,
 * the same reading `env.ts` gives the engine's own numeric variables.
 */
export function wallClock(ms: number): number {
  const raw = Number(process.env.MISMEM_TEST_SLOWNESS ?? "");
  const factor = Number.isFinite(raw) && raw > 0 ? raw : 1;
  return Math.round(ms * factor);
}
