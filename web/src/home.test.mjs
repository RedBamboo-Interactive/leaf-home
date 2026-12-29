import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { migrateBackground } from "./background.ts"

test("Home is independent of optional contributors and has one ordinary settings entry", () => {
  const m = JSON.parse(readFileSync(new URL("../../plugin.json", import.meta.url)))
  assert.equal(m.frontend.route, "/apps/home")
  assert.equal(m.frontend.pwa, false)
  assert.deepEqual(m.frontend.settings, {})
  assert.deepEqual(m.frontend.slots.map(s => s.id), ["weather", "widgets", "media", "conversation", "agent-settings"])
  assert.equal(m.backend, undefined)
  assert.deepEqual(m.requires ?? [], [])
})
test("a background preference follows the user once and retains the old record for rollback", () => {
  const old = JSON.stringify({ agentId: "a", useAmbience: true })
  const data = new Map([["nova-home-agent:a", old], ["nova-home-agent:b", "{"]])
  const store = { getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v) }
  const key = migrateBackground(store, "a")
  assert.deepEqual(JSON.parse(data.get(key)), { useAmbience: true })
  assert.equal(data.get(migrateBackground(store, "b")), undefined)
  data.set(key, '{"useAmbience":false}')
  assert.equal(JSON.parse(data.get(migrateBackground(store, "a"))).useAmbience, false)
  assert.equal(data.get("nova-home-agent:a"), old)
})
