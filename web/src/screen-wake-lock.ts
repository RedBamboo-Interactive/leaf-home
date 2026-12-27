export type WakeStatus = "idle" | "requesting" | "active" | "blocked" | "released"

/** Own a screen wake lock only while this Home view is visible and enabled. */
export function keepScreenAwake(document: Document, wakeLock: WakeLock, report: (status: WakeStatus) => void) {
  let active = true
  let pending = false
  let lock: WakeLockSentinel | undefined

  function onRelease(event: Event) {
    if (event.currentTarget !== lock) return
    lock = undefined
    report(document.visibilityState === "visible" ? "released" : "idle")
  }

  function release() {
    const previous = lock
    lock = undefined
    previous?.removeEventListener("release", onRelease)
    if (previous && !previous.released) void previous.release().catch(() => {})
  }

  async function update() {
    if (document.visibilityState !== "visible") {
      release()
      report("idle")
      return
    }
    if (pending || (lock && !lock.released)) return
    pending = true
    report("requesting")
    try {
      const acquired = await wakeLock.request("screen")
      if (!active || document.visibilityState !== "visible") {
        if (!acquired.released) void acquired.release().catch(() => {})
      } else if (acquired.released) {
        report("released")
      } else {
        lock = acquired
        acquired.addEventListener("release", onRelease, { once: true })
        report("active")
      }
    } catch {
      if (active && document.visibilityState === "visible") report("blocked")
    } finally {
      pending = false
    }
  }

  document.addEventListener("visibilitychange", update)
  document.addEventListener("pointerup", update)
  document.addEventListener("keyup", update)
  void update()
  return () => {
    active = false
    document.removeEventListener("visibilitychange", update)
    document.removeEventListener("pointerup", update)
    document.removeEventListener("keyup", update)
    release()
    report("idle")
  }
}
