import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import test from "node:test"
import { buildMetadata, canonical, checkDependencyCommits, SHARED, validateInput, validateVersionOverride } from "../scripts/release/metadata.mjs"

const root = resolve(import.meta.dirname, "..")
const read = (path) => readFileSync(join(root, path), "utf8")
const manifest = JSON.parse(read("plugin.json"))
const packageJson = JSON.parse(read("web/package.json"))
const input = JSON.parse(read("release/producer-input.v1.json"))

test("Home is one optional frontend-only extension with one version", () => {
  assert.doesNotThrow(() => validateInput(input, manifest, packageJson))
  assert.deepEqual(input.component, { id: "home", kind: "extension", version: manifest.version })
  for (const key of ["backendProject", "testProject", "leafSdk"]) assert.equal(key in input, false)
  assert.equal(existsSync(join(root, "src")), false)
  assert.throws(() => validateInput(input, { ...manifest, backend: { assembly: "Dummy" } }, packageJson), /frontend-only/)
  assert.throws(() => validateInput({ ...input, backendProject: "src/Dummy.csproj" }, manifest, packageJson), /unexpected or missing fields/)
})

test("shells that do not hand /home and startup to this extension are refused", () => {
  // No RedLeaf release with kernel API 0.1.25 has the alias, the startup switch or the backdrop Home draws in.
  assert.equal(manifest.kernelApi, "^0.1.26")
})

test("the release toolchain is the one the repository pins", () => {
  assert.equal(JSON.parse(read("global.json")).sdk.version, input.toolchain.dotnetSdk)
  assert.equal(packageJson.engines.node, input.toolchain.node)
  assert.equal(packageJson.packageManager, `pnpm@${input.toolchain.pnpm}`)
})

test("shared packages are local links and their commits are never committed", () => {
  const lock = read("web/pnpm-lock.yaml")
  for (const [, , sourcePath] of SHARED) assert.ok(lock.includes(`specifier: link:../../redbamboo-packages/${sourcePath}`))
  for (const pinned of [
    { ...input, redleafReleaseToolCommit: "1".repeat(40) },
    { ...input, redbamboo: { ...input.redbamboo, commit: "2".repeat(40) } },
  ]) assert.throws(() => validateInput(pinned, manifest, packageJson), /builder inputs/)
})

test("a Nightly version changes the three version fields and nothing else", () => {
  const head = structuredClone({ manifest, input, packageJson })
  const next = structuredClone(head)
  next.manifest.version = next.input.component.version = next.packageJson.version = "9.8.7"
  assert.doesNotThrow(() => validateVersionOverride(head, next))
  assert.throws(() => validateVersionOverride(head, head), /change together/)
  next.packageJson.version = "9.8.6"
  assert.throws(() => validateVersionOverride(head, next), /change together/)
  next.packageJson.version = "9.8.7"
  next.manifest.description = "changed"
  assert.throws(() => validateVersionOverride(head, next), /beyond its version fields/)
})

test("the builder's commits must be exact and match the checkouts", () => {
  const supplied = { redleaf: "1".repeat(40), redbamboo: "2".repeat(40) }
  assert.doesNotThrow(() => checkDependencyCommits(supplied, supplied))
  assert.throws(() => checkDependencyCommits({ ...supplied, redleaf: "1111111" }, supplied), /--redleaf-commit must be one full/)
  assert.throws(() => checkDependencyCommits(supplied, { ...supplied, redbamboo: "3".repeat(40) }), /RedBamboo checkout is at 3{40}/)
})

test("metadata is deterministic, channel-neutral and records the builder's commits", () => {
  const source = {
    commit: "b".repeat(40),
    url: "https://github.com/RedBamboo-Interactive/leaf-home",
    redbambooUrl: "https://github.com/RedBamboo-Interactive/redbamboo-packages",
    redleafCommit: "1".repeat(40),
    redbambooCommit: "2".repeat(40),
    builtAt: "2026-12-23T08:00:00.000Z",
  }
  const text = canonical(buildMetadata(input, manifest, source))
  assert.equal(text, canonical(buildMetadata(structuredClone(input), manifest, source)))
  assert.doesNotMatch(text, /stable|nightly|channel/i)
  const metadata = JSON.parse(text)
  assert.deepEqual(metadata.build, { frontendDirectory: "web" })
  assert.deepEqual(metadata.compatibility, { kernelApi: manifest.kernelApi })
  assert.equal(metadata.toolchain.releaseTool, source.redleafCommit)
  assert.deepEqual(metadata.buildInputs.map(({ id, commit }) => [id, commit]), SHARED.map(([id]) => [id, source.redbambooCommit]))
  assert.deepEqual(metadata.dependencyLocks.map(({ ecosystem }) => ecosystem), ["npm", "npm"])
})
