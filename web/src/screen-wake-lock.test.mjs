import assert from "node:assert/strict"
import test from "node:test"
import { keepScreenAwake } from "./screen-wake-lock.ts"

function fixture() {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" })
  const requests = []
  const statuses = []
  const stop = keepScreenAwake(document, {
    request(type) {
      assert.equal(type, "screen")
      return new Promise((resolve, reject) => requests.push({ resolve, reject }))
    },
  }, status => statuses.push(status))
  function visibility(state) {
    document.visibilityState = state
    document.dispatchEvent(new Event("visibilitychange"))
  }
  async function grant(index) {
    const lock = Object.assign(new EventTarget(), {
      released: false,
      async release() {
        this.released = true
        this.dispatchEvent(new Event("release"))
      },
    })
    requests[index].resolve(lock)
    await Promise.resolve()
    return lock
  }
  return { document, requests, statuses, stop, visibility, grant }
}

test("Home reacquires the wake lock on foregrounding and releases it on departure", async () => {
  const { requests, stop, visibility, grant } = fixture()
  const first = await grant(0)
  assert.equal(first.released, false)
  visibility("hidden")
  assert.equal(first.released, true)
  assert.equal(requests.length, 1)
  visibility("visible")
  const second = await grant(1)
  assert.equal(second.released, false)
  stop()
  assert.equal(second.released, true)
  visibility("visible")
  assert.equal(requests.length, 2)
})

test("Home releases a wake lock granted after cleanup", async () => {
  const { stop, grant } = fixture()
  stop()
  assert.equal((await grant(0)).released, true)
})

test("Home reports a refusal or platform release and retries on the next interaction", async () => {
  const { document, requests, statuses, stop, grant } = fixture()
  requests[0].reject(new DOMException("Battery saver", "NotAllowedError"))
  await Promise.resolve()
  assert.equal(statuses.at(-1), "blocked")
  document.dispatchEvent(new Event("pointerup"))
  const lock = await grant(1)
  assert.equal(statuses.at(-1), "active")
  await lock.release()
  assert.equal(statuses.at(-1), "released")
  document.dispatchEvent(new Event("keyup"))
  await grant(2)
  assert.equal(statuses.at(-1), "active")
  stop()
  assert.equal(statuses.at(-1), "idle")
})
