# DCC Core

Shared infrastructure for the VentysGrimm Dungeon Crawler Carl Foundry module suite.

## Requirements
- Foundry Virtual Tabletop V14.
- No third-party modules are required.
- Feature modules remain independently responsible for their own gameplay features.

## API 0.1.0
The API is exposed as `game.dccCore` after Foundry's init hook.

- `events.publish(topic, payload, metadata)`
- `events.subscribe(topic, handler, { owner })` returns an unsubscribe function.
- `registry.register(id, descriptor)`, `unregister(id)`, `setStatus(id, status, details)`
- `registry.get(id)`, `list()`, `hasCapability(name)`, `providers(name)`
- `compatibility.check({ moduleId, requiredApi, minimumFoundry, maximumFoundry })`
- `permissions.isGM()`, `canOwn(actor)`, `canObserve(actor)`, `requireGM(action)`
- `diagnostics.get()`, `diagnostics.clear()`, `diagnostics.report(level, code, message, details)`
- `environment.discover()`

Event topics must be namespaced identifiers such as `dcc.systemai.defeat.detected`. Events carry a version, timestamp, source, correlation ID, and cloned payload. Handler errors are isolated and recorded as diagnostics.

## Integration contract
Feature modules should treat DCC Core as an optional enhancement during migration. They must retain standalone behavior when Core is missing or inactive. Never make third-party modules a hard dependency. Third-party API calls belong in isolated adapters owned by the consuming feature module.

## Capability boundary
Core owns infrastructure only: registry, event transport, compatibility checks, permissions, environment discovery, and diagnostics. System AI, Popularity, Safe Room, Clubs, and HUD retain their specialized gameplay and presentation features.
