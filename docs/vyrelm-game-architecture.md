# VYRELM Game Infrastructure

The shared runtime lives under `src/vyrelm/runtime` and services under `src/vyrelm/services`. It is intentionally not imported by the portal pages; ordinary Studio and VYRELM routes therefore do not load game code.

## Runtime and lifecycle

`GameHost` coordinates one explicitly requested session: it asks the registry to load the module, creates its typed context, initializes it, and moves the lifecycle through `idle`, `loading`, `ready`, `playing`, `paused`, `completed`, `error`, and `disposed`. Invalid transitions throw `InvalidLifecycleTransitionError`. Visibility changes pause a playing session and resume it only when that pause was automatic. Initialization/runtime failures are represented by `GameRuntimeError` with a player-safe `userMessage`; technical causes remain available for diagnostics. Reinitialization is allowed after error or completion, and disposal is repeatable.

`GameContext` supplies the game identifier, container/canvas, lifecycle API, game-scoped storage, shared settings, audio access, a resource scope, and an abort signal. A future module implements `initialize(context)` and may implement start, pause, resume, complete, and dispose hooks. Event listeners, animation loops, and other owned resources should be registered through `context.resources`.

## Registry and loading

`src/data/games.ts` remains the single source for the five public game records and stable identifiers. `GameRegistry` stores only optional loader functions; it does not duplicate catalog presentation data or eagerly import game modules. No loaders are registered in this phase. Registration is explicit, and a module remains non-playable unless its registration explicitly opts in. Loading an unknown, unimplemented, or non-playable game returns a typed runtime error.

## Storage and settings

`NamespacedStorage` stores versioned JSON envelopes under `vyrelm:<namespace>:<key>`. The shared settings namespace is `settings`; individual games receive only their own `game:<id>:preferences` and `game:<id>:progress` namespaces. Reads validate data and support sequential version migrations. Malformed, unsupported, or unmigratable values return defaults with a clear warning. Unavailable storage, access failures, and quota errors fall back to a per-instance in-memory map without touching unrelated keys. No personal data is stored.

Settings default to enabled sound channels, conservative volume levels, and the system reduced-motion preference. Values are normalized and volume is clamped from 0 to 1. Settings changes are persisted through the versioned storage service and can be observed through subscriptions.

## Audio policy

`AudioManager` creates no `AudioContext` during import or construction. `enableFromUserGesture(event)` requires a trusted click, pointer-up, touch-end, or key-down event, then resumes a suspended context if needed. Master, music, and effects gains follow shared settings. Audio is never autoplayed, and the manager owns and safely closes its context on disposal.

## Integrating a future game

1. Implement a module matching `GameModule` in a game-specific VYRELM directory.
2. Register a dynamic-import loader for its existing catalog `GameId`; keep it non-playable until initialization and UX are ready.
3. Use only its provided scoped storage, shared settings/audio, and registered resource cleanup.
4. Have an explicit game-launch surface request `GameHost.initialize()`; do not import a module from portal pages or expose a play action before the game is playable.

Gameplay, game routes/loaders, scoring, saves beyond lightweight metadata, 3D rendering, sound assets, audio UI, ads, analytics, backend services, accounts, cloud sync, and multiplayer are intentionally deferred.
