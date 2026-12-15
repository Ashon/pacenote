/** Lengths of time in milliseconds, for timers and date arithmetic */
export const SECOND = 1000
export const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/**
 * What the work gives, or undefined once ms went by first: for a wait that
 * must not hang what is waiting (the work goes on, its answer unused)
 */
export function inTime<T>(
  work: Promise<T>,
  ms: number
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    work.finally(() => clearTimeout(timer)),
    new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), ms)
      timer.unref?.()
    }),
  ])
}
