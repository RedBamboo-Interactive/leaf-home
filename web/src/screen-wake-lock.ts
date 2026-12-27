/** Own a screen wake lock only while this Home view is visible and enabled. */
export function keepScreenAwake(document: Document, wakeLock: WakeLock) {
  let active = true
  let pending = false
  let lock: WakeLockSentinel | undefined

  function release() {
    const previous = lock
    lock = undefined
    if (previous && !previous.released) void previous.release().catch(() => {})
  }

  async function update() {
    if (document.visibilityState !== "visible") {
      release()
      return
    }
    if (pending || (lock && !lock.released)) return
    pending = true
    try {
      const acquired = await wakeLock.request("screen")
      if (active && document.visibilityState === "visible") lock = acquired
      else void acquired.release().catch(() => {})
    } catch {
      // Android can deny this in battery saver. Retry when the page next becomes visible.
    } finally {
      pending = false
    }
  }

  document.addEventListener("visibilitychange", update)
  void update()
  return () => {
    active = false
    document.removeEventListener("visibilitychange", update)
    release()
  }
}
