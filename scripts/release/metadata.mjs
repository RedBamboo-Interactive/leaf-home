import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

// Home is frontend-only: no .NET project, no Leaf.Sdk and no NuGet lock. The .NET SDK in the toolchain is the one
// RedLeaf's packer and ReleaseTool run on. The release input names the dependencies and commits none of their
// commits: the builder passes --redleaf-commit and --redbamboo-commit, which are checked against the checkouts and
// recorded here.
const INPUT_KEYS = ["classification", "component", "dependencies", "frontendDirectory", "inputType", "redbamboo", "runtimeRequirements", "schemaVersion", "targetPlatform", "toolchain"]
const VERSION_FILES = ["plugin.json", "release/producer-input.v1.json", "web/package.json"]
export const SHARED = [
  ["redbamboo-ui", "@redbamboo/ui", "packages/ui"],
  ["redbamboo-utility", "@redbamboo/utility", "packages/utility"],
]

function fail(message) { throw new Error(message) }
function json(path) { return JSON.parse(readFileSync(path, "utf8")) }
function keys(value) { return Object.keys(value).sort() }
function exactKeys(value, expected, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) || JSON.stringify(keys(value)) !== JSON.stringify([...expected].sort())) fail(`${label} has unexpected or missing fields.`)
}
export function canonical(value) {
  const sort = (item) => Array.isArray(item) ? item.map(sort) : item && typeof item === "object"
    ? Object.fromEntries(keys(item).map((key) => [key, sort(item[key])])) : item
  return `${JSON.stringify(sort(value), null, 2)}\n`
}
function same(actual, expected, label) {
  if (canonical(actual) !== canonical(expected)) fail(`${label} drifted.`)
}
// Only trailing whitespace goes: the first column of git's porcelain status is significant.
function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", windowsHide: true })
  if (result.error || result.status !== 0) fail((result.stderr || result.stdout || result.error?.message || `${command} failed`).trim())
  return result.stdout.trimEnd()
}
function git(root, ...args) { return run("git", ["-C", root, ...args]) }
function facts(path) { return { sizeBytes: statSync(path).size, sha256: createHash("sha256").update(readFileSync(path)).digest("hex") } }
function status(root) { return git(root, "status", "--porcelain=v1", "--untracked-files=all") }

export function validateInput(input, manifest, packageJson) {
  if (input && ("redleafReleaseToolCommit" in input || (input.redbamboo && "commit" in input.redbamboo))) {
    fail("Dependency commits are builder inputs (--redleaf-commit, --redbamboo-commit); release/producer-input.v1.json must not commit them.")
  }
  exactKeys(input, INPUT_KEYS, "producer input")
  exactKeys(input.component, ["id", "kind", "version"], "component")
  exactKeys(input.toolchain, ["dotnetSdk", "msbuild", "node", "pnpm"], "toolchain")
  if (input.schemaVersion !== 1 || input.inputType !== "home-extension-release-producer-input") fail("Unsupported producer input.")
  if (input.classification !== "optional") fail("Home must be classified optional.")
  same(input.component, { id: "home", kind: "extension", version: manifest.version }, "producer component identity")
  same(input.targetPlatform, { operatingSystem: "windows", architecture: "x64" }, "target platform")
  if (input.frontendDirectory !== "web") fail("Home builds its frontend from web.")
  if (manifest.id !== "home" || !manifest.kernelApi || manifest.backend !== undefined || !manifest.frontend) fail("plugin.json must describe the frontend-only Home extension.")
  if (manifest.build !== undefined) fail("Source plugin.json must not contain release build evidence.")
  if ((manifest.permissions ?? []).length !== 0) fail("Home declares no permissions.")
  if (packageJson.name !== manifest.frontend.package || packageJson.version !== manifest.version) fail("web/package.json does not match plugin.json.")
  if (packageJson.packageManager !== `pnpm@${input.toolchain.pnpm}` || packageJson.engines?.node !== input.toolchain.node) fail("web/package.json Node/pnpm pins do not match producer input.")
  same(input.redbamboo, {
    repository: "RedBamboo-Interactive/redbamboo-packages",
    lockPath: "pnpm-lock.yaml",
    inputs: SHARED.map(([id, name, sourcePath]) => ({ id, name, sourcePath })),
  }, "RedBamboo inputs")
  same(Object.fromEntries(Object.entries(packageJson.dependencies).filter(([name]) => name.startsWith("@redbamboo/"))),
    Object.fromEntries(SHARED.map(([, name, sourcePath]) => [name, `link:../../redbamboo-packages/${sourcePath}`])), "frontend shared dependencies")
  same([input.dependencies, input.runtimeRequirements], [[], []], "Home's empty component dependencies and runtime requirements")
}

// A Nightly publishes a version above the committed one by editing the three version fields and nothing else.
export function validateVersionOverride(head, current) {
  const [headVersion, version] = [head.manifest.version, current.manifest.version]
  const versions = (state) => [state.manifest.version, state.input.component.version, state.packageJson.version]
  if (versions(head).some((value) => value !== headVersion)) fail("Committed Home versions are inconsistent.")
  if (version === headVersion || versions(current).some((value) => value !== version)) fail("The three Home versions must change together.")
  const restored = structuredClone(current)
  restored.manifest.version = restored.input.component.version = restored.packageJson.version = headVersion
  same(restored, head, "Home release input beyond its version fields")
}

function checkRepository(root, input, manifest, packageJson) {
  const changes = status(root)
  if (!changes) return
  if (changes.split(/\r?\n/).sort().join("\n") !== VERSION_FILES.map((path) => ` M ${path}`).sort().join("\n")) fail("The Home checkout must be clean except for its three version fields.")
  const [headManifest, headInput, headPackage] = VERSION_FILES.map((path) => JSON.parse(git(root, "show", `HEAD:${path}`)))
  validateVersionOverride({ manifest: headManifest, input: headInput, packageJson: headPackage }, { manifest, input, packageJson })
}

// The builder-supplied dependency commits, each the exact HEAD of the checkout it names.
export function checkDependencyCommits(supplied, checkouts) {
  for (const [option, label, key] of [["--redleaf-commit", "RedLeaf", "redleaf"], ["--redbamboo-commit", "RedBamboo", "redbamboo"]]) {
    if (!/^[a-f0-9]{40}$/.test(supplied[key])) fail(`${option} must be one full lowercase commit SHA.`)
    if (checkouts[key] !== supplied[key]) fail(`The ${label} checkout is at ${checkouts[key]}, but the builder supplied ${supplied[key]}.`)
  }
}

export function buildMetadata(input, manifest, source) {
  return {
    schemaVersion: 1,
    metadataType: "redleaf-extension-release-metadata",
    classification: input.classification,
    compatibility: { kernelApi: manifest.kernelApi },
    targetPlatform: input.targetPlatform,
    buildId: `source-${source.commit}`,
    builtAt: source.builtAt,
    repository: { id: input.component.id, repositoryUrl: source.url, commit: source.commit },
    toolchain: { ...input.toolchain, releaseTool: source.redleafCommit },
    build: { frontendDirectory: input.frontendDirectory },
    buildInputs: input.redbamboo.inputs.map(({ id, sourcePath }) => ({ id, repositoryUrl: source.redbambooUrl, commit: source.redbambooCommit, sourcePath })),
    dependencyLocks: [
      { id: "redbamboo-pnpm-lock", ecosystem: "npm", path: "redbamboo-packages/pnpm-lock.yaml" },
      { id: "web-pnpm-lock", ecosystem: "npm", path: "web/pnpm-lock.yaml" },
    ],
    sboms: [],
    dependencies: input.dependencies,
    runtimeRequirements: input.runtimeRequirements,
  }
}

export function validateDescriptor(descriptor, metadata, artifactPath, lockFiles, manifest) {
  const { componentId, componentKind, classification, version } = descriptor
  same({ componentId, componentKind, classification, version }, { componentId: "home", componentKind: "extension", classification: "optional", version: manifest.version }, "descriptor identity")
  same(descriptor.compatibility, metadata.compatibility, "descriptor compatibility")
  same(descriptor.targetPlatform, metadata.targetPlatform, "descriptor target platform")
  const { build, buildInputs, dependencyLocks, repository } = descriptor.evidence
  if (repository.commit !== metadata.repository.commit) fail("Descriptor source commit is invalid.")
  if (build.backendProject != null || build.frontendDirectory !== "web") fail("Descriptor layout must be frontend-only.")
  same(buildInputs, metadata.buildInputs, "descriptor build inputs")
  same(dependencyLocks, metadata.dependencyLocks.map((item) => ({ ...item, ...facts(lockFiles[item.id]) })), "descriptor dependency locks")
  const { sizeBytes, sha256 } = descriptor.artifact
  same({ sizeBytes, sha256 }, facts(artifactPath), "descriptor artifact facts")
  same(descriptor.permissions, [], "descriptor permissions")
  same(descriptor.provisioning, { present: false, payloadPaths: [], runtimeRequirements: [] }, "descriptor provisioning")
  same(descriptor.slots.map(({ surface, role, id }) => `${surface} ${role} ${id}`).sort(),
    manifest.frontend.slots.map(({ id }) => `frontend provides ${id}`).sort(), "descriptor slots")
}

function options(values) {
  const parsed = new Map()
  for (let i = 0; i < values.length; i += 2) {
    if (!values[i]?.startsWith("--") || values[i + 1] === undefined) fail("Arguments must use --name value.")
    parsed.set(values[i].slice(2), values[i + 1])
  }
  return (name) => parsed.get(name) ?? fail(`--${name} is required.`)
}

function collect(get) {
  const [repository, redbamboo, redleaf] = ["repository", "redbamboo", "redleaf"].map((name) => resolve(get(name)))
  const input = json(get("input"))
  const manifest = json(resolve(repository, "plugin.json"))
  const packageJson = json(resolve(repository, "web/package.json"))
  validateInput(input, manifest, packageJson)
  for (const path of ["provision.json", "payload", "seeds"]) if (existsSync(resolve(repository, path))) fail(`Home ships no ${path}.`)
  checkRepository(repository, input, manifest, packageJson)
  if (status(redbamboo)) fail("RedBamboo checkout must be clean.")
  if (status(redleaf)) fail("RedLeaf checkout must be clean.")
  const commit = git(repository, "rev-parse", "HEAD")
  if (commit !== get("source-commit")) fail("The Home checkout does not match --source-commit.")
  const supplied = { redleaf: get("redleaf-commit"), redbamboo: get("redbamboo-commit") }
  checkDependencyCommits(supplied, { redleaf: git(redleaf, "rev-parse", "HEAD"), redbamboo: git(redbamboo, "rev-parse", "HEAD") })
  for (const item of input.redbamboo.inputs) git(redbamboo, "cat-file", "-e", `HEAD:${item.sourcePath}`)
  const epoch = get("source-date-epoch")
  if (!/^\d+$/.test(epoch) || epoch !== git(repository, "show", "-s", "--format=%ct", "HEAD")) fail("--source-date-epoch must equal the Home commit timestamp.")
  const pnpm = process.platform === "win32"
    ? run(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", "corepack.cmd pnpm --version"])
    : run("corepack", ["pnpm", "--version"])
  same({ node: process.version.slice(1), pnpm, dotnetSdk: run("dotnet", ["--version"]), msbuild: run("dotnet", ["msbuild", "-version", "-nologo"]).split(/\r?\n/).at(-1) },
    input.toolchain, "installed toolchain")
  const metadata = buildMetadata(input, manifest, {
    commit,
    url: git(repository, "config", "--get", "remote.origin.url"),
    redbambooUrl: git(redbamboo, "config", "--get", "remote.origin.url"),
    redleafCommit: supplied.redleaf,
    redbambooCommit: supplied.redbamboo,
    builtAt: new Date(Number(epoch) * 1000).toISOString(),
  })
  const locks = { "redbamboo-pnpm-lock": resolve(redbamboo, input.redbamboo.lockPath), "web-pnpm-lock": resolve(repository, "web/pnpm-lock.yaml") }
  return { manifest, metadata, locks }
}

function main() {
  const mode = process.argv[2]
  if (mode !== "generate" && mode !== "validate") fail("Mode must be generate or validate.")
  const get = options(process.argv.slice(3))
  const state = collect(get)
  if (mode === "generate") {
    writeFileSync(get("output"), canonical(state.metadata), { encoding: "utf8", flag: "wx" })
    return
  }
  const metadata = json(get("metadata"))
  same(metadata, state.metadata, "generated metadata")
  validateDescriptor(json(get("descriptor")), metadata, get("artifact"), state.locks, state.manifest)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try { main() } catch (error) { process.stderr.write(`release metadata: ${error.message}\n`); process.exitCode = 1 }
}
