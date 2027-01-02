# DCC Core

DCC Core is the shared infrastructure layer for the VentysGrimm Dungeon Crawler Carl Foundry VTT module suite. It provides a stable client-side API for module registration, namespaced event transport, capability discovery, compatibility checks, permission helpers, diagnostics and GM-authorized Actor creation.

## Requirements and boundaries

- Foundry VTT V14.
- Dungeon Crawler Carl system 2.0.0 or later within the V14 compatibility range.
- No third-party module is required.
- Feature modules remain independently responsible for gameplay rules, data and UI.
- Core does not replace Foundry interfaces or modify Foundry core files.
- Core is an optional enhancement during migration: each feature module must continue to work when Core is missing, inactive or incompatible.

## Installation

Install the module through Foundry's module installer using the manifest URL in `module.json`, or place the repository contents in `Data/modules/dcc-core`. Enable **DCC Core** in Manage Modules. The public API becomes available as `game.dccCore` during Foundry's `init` hook.

## GM tools

Open **Game Settings → Configure Settings → Module Settings → DCC Core**.

- **Core Dashboard** lists modules that have registered with Core, their versions, status and capabilities. It also displays the most recent 100 diagnostic entries and provides a GM-only clear action.
- **Crawler / NPC Creator** creates a native DCC PC Actor for a crawler or Mob Actor for an NPC. It checks the installed system's available Actor document types and requires GM permission. Complete the resulting Actor's game statistics and features on its official sheet.

Actor creation is a convenience service, not a replacement for the official DCC Actor sheet or system creation workflow. Feature modules should use the actor service only when it is available and compatible.

## API 0.2.1

The API is exposed as `game.dccCore` after `init`. Its numeric `apiVersion` is `1`; its package/API implementation version is `0.2.1`.

### Events

- `events.publish(topic, payload, metadata)`
- `events.subscribe(topic, handler, { owner })` returns an unsubscribe function.

Topics must be namespaced identifiers, for example `dcc.systemai.defeat.detected` or `dcc.popularity.changed`. Event records include topic, version, timestamp, source, correlation ID and a cloned payload. Subscribers receive an independent cloned event. A failing subscriber is isolated and recorded in diagnostics; it does not stop other subscribers.

Example:

```js
const core = game.dccCore;
let unsubscribe;

if (core?.compatibility.check({ moduleId: "dcc-system-ai", requiredApi: 1 }).compatible) {
  unsubscribe = core.events.subscribe("dcc.mobforge.mob.defeated", event => {
    console.log("Defeat event:", event.payload);
  }, { owner: "dcc-system-ai" });

  core.events.publish("dcc.systemai.defeat.detected", {
    actorId: "ACTOR_ID",
    tokenUuid: "Scene.SCENE_ID.Token.TOKEN_ID"
  }, { source: "dcc-system-ai", version: 1 });
}

// Call unsubscribe() when the consuming module is shutting down, if applicable.
```

### Module registry and capabilities

- `registry.register(id, descriptor)`
- `registry.unregister(id)`
- `registry.setStatus(id, status, details)`
- `registry.get(id)`, `registry.list()`
- `registry.hasCapability(name)`, `registry.providers(name)`

Use stable module IDs and namespaced capability IDs. Re-registering a module replaces its descriptor and removes its previous capability ownership, preventing stale capability providers. Suggested statuses include `registered`, `active`, `degraded` and `error`.

Example:

```js
Hooks.once("ready", () => {
  const core = game.dccCore;
  if (!core?.compatibility.check({ moduleId: "dcc-popularity", requiredApi: 1 }).compatible) return;

  core.registry.register("dcc-popularity", {
    title: "DCC Popularity",
    version: game.modules.get("dcc-popularity")?.version ?? "0.0.0",
    apiVersion: 1,
    capabilities: ["popularity.tracking", "popularity.voting"]
  });
  core.registry.setStatus("dcc-popularity", "active");
});
```

### Compatibility

`compatibility.check({ moduleId, requiredApi, minimumFoundry, maximumFoundry })` returns a structured compatibility result. Foundry generation defaults to 14, and Core API version defaults to 1. Invalid numeric ranges throw a validation error.

### Permissions

- `permissions.isGM()`
- `permissions.canOwn(actor)`
- `permissions.canObserve(actor)`
- `permissions.requireGM(action)` throws when the current user is not a GM.
- `permissions.visibleActorData(actor)` returns limited actor identity data only when the current user can observe it; otherwise it returns null.

These are client-side convenience checks, not a substitute for Foundry's document permission enforcement. Any operation that writes documents must still be authorized by Foundry.

### Diagnostics and environment

- `diagnostics.get()` returns a copy of the diagnostic history.
- `diagnostics.clear()` is GM-only.
- `diagnostics.report(level, code, message, details)` records a diagnostic.
- `environment.discover()` returns installed module metadata and emits `core.environment.discovered`.

The in-memory diagnostic buffer is capped at 250 entries. Diagnostics are not a persistent log and are cleared when the world client reloads.

### Actor creation

- `actors.createCrawler(options)` creates a native `pc` Actor.
- `actors.createNPC(options)` creates a native `mob` Actor.
- `actors.listTypes()` returns the Actor document types exposed by the active system.

Creation requires a GM and validates that the required Actor type exists when the system exposes its document type list. Options support `name`, `img`, `folder`, `data` (system data), `ownership`, `prototypeToken` and `flags`. The service emits `core.actor.created` and `dccCore:actorCreated` after successful creation.

## Integration contract

1. Treat Core as optional. Check that `game.dccCore` exists and that `compatibility.check()` succeeds before using it.
2. Preserve standalone behavior when Core is unavailable. Do not make DCC Core a hard dependency unless a future module release explicitly changes its support policy.
3. Register a module and its capabilities after `ready`; unregister event subscriptions when the consuming module is deactivated or reinitialized.
4. Namespace event topics and capability names with the feature module ID.
5. Keep third-party integrations in isolated adapters owned by the consuming feature module.
6. Keep gameplay rules, UI, settings and document ownership in their respective feature modules.
7. Do not use Core events as a security boundary. Validate permissions and document ownership at the point of every write.

## Capability boundary

Core owns infrastructure only: registry, event transport, compatibility checks, permission helpers, environment discovery, diagnostics and shared Actor creation services. System AI, Popularity, Safe Room, Clubs, Loot Box Forge, Mob Forge, Announcement Force and HUD retain their specialized gameplay features and presentation. HUD panels are registered through the HUD's own public interface API; Core does not absorb HUD rendering responsibilities.

## Validation status

This repository currently contains the runtime API, GM dashboard, Actor creator and manifest. Automated tests and a live Foundry V14 smoke test have not yet been established for this repository. Verify the module in a disposable V14 world before using it in a live campaign, especially Actor creation against the exact installed DCC system version.
