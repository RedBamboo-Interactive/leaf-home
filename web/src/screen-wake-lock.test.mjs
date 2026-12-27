import assert from "node:assert/strict"
import test from "node:test"
import { keepScreenAwake } from "./screen-wake-lock.ts"

function fixture() {
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" })
  const requests = []
  const stop = keepScreenAwake(document, {
    request(type) {
      assert.equal(type, "screen")
      return new Promise(resolve => requests.push(resolve))
    },
  })
  function visibility(state) {
    document.visibilityState = state
    document.dispatchEvent(new Event("visibilitychange"))
  }
  async function grant(index) {
    const lock = {
      released: false,
      async release() { this.released = true },
    }
    requests[index](lock)
    await Promise.resolve()
    return lock
  }
  return { requests, stop, visibility, grant }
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
