# Leaf Home

Home is a frontend-only RedLeaf extension. The regular app entry is `/apps/home`.
The shell keeps `/home` as a bookmark alias and owns the device startup switch.
Home has no additional server or dependency on an agent. Its device display settings use the
browser's local storage. Fullscreen on launch uses the optional RedLeaf Home shortcut supplied
by the shell. Configure it in Settings → Home on the device where it will run.

## Contributions

Each provider registers its own UI through `frontend.extensions` with target `home`.
Leaf loads it inside the provider's scoped CSS boundary. Keep one contributor per
position in the default distribution. Missing providers leave the position empty.

| Slot | Shipped by | Context |
| --- | --- | --- |
| weather | Presence | Renders fresh conditions beside the date. |
| widgets | Optional extensions | Compact status and navigation below the clock, hidden during prompts and calls. |
| media | Smart Home | Optional backdrop element for artwork light. Uses the existing music store. |
| conversation | Nova | Optional portrait element and a setMode callback accepting idle, prompt or call. Reset to idle on unmount. |
| agent-settings | Nova | Renders the shared agent picker and validates LIVE selection. |

The host controls presentation only. Voice, playback, permissions and location
remain with their providers. Home never receives their credentials or media.
Calls require a configured Leaf Voice provider through Nova.

## Build and verify

Place redbamboo-packages alongside this checkout, use the versions in web/package.json
and run the following from web.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run typecheck
pnpm run build:pkg
```

Package the repository using RedLeaf's build-leafpkg.ps1. kernelApi starts at the first
released shell that hands `/home` over to this extension. Verify a single entry in the app switcher and
Settings, startup opt-out, bookmarks, missing providers and an unavailable microphone.

## Release

Leaf's Nightly builds this repository with the generic extension recipe. The inputs are
`release/producer-input.v1.json`, `scripts/release/metadata.mjs` and `global.json`; the
.NET SDK there runs RedLeaf's packer, Home has no .NET code. The builder supplies the RedLeaf
and redbamboo-packages commits, so none is committed here. `pnpm test` includes the release
contract. Keep the version equal in plugin.json, the producer input and web/package.json.
