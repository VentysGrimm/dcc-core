const MODULE_ID = "dcc-core";
const API_VERSION = 1;
const listeners = new Map();
const modules = new Map();
const capabilities = new Map();
const diagnostics = [];

const clone = value => foundry.utils.deepClone(value);
const now = () => new Date().toISOString();
const validName = value => typeof value === "string" && /^[a-z0-9][a-z0-9._-]{1,95}$/i.test(value);

function report(level, code, message, details = {}) {
  const entry = { at: now(), level, code, message: String(message), details: clone(details) };
  diagnostics.push(entry);
  if (diagnostics.length > 250) diagnostics.shift();
  const method = level === "error" ? "error" : level === "warn" ? "warn" : "info";
  console[method]("DCC Core | " + code + " | " + message, details);
  Hooks.callAll("dccCore:diagnostic", clone(entry));
  return entry;
}

function publish(topic, payload = {}, metadata = {}) {
  if (!validName(topic)) throw new Error("Event topic must be a namespaced identifier.");
  const event = Object.freeze({
    topic,
    version: Number(metadata.version ?? 1),
    at: now(),
    source: String(metadata.source ?? "unknown"),
    correlationId: metadata.correlationId ?? foundry.utils.randomID(),
    payload: clone(payload)
  });
  if (!Number.isInteger(event.version) || event.version < 1) throw new Error("Event version must be a positive integer.");
  Hooks.callAll("dccCore:event", event);
  const handlers = [...(listeners.get(topic) ?? [])];
  for (const entry of handlers) {
    try { entry.handler(clone(event)); }
    catch (error) { report("error", "event-handler-failed", "A handler failed for " + topic, { error: error.message }); }
  }
  return event;
}

function subscribe(topic, handler, options = {}) {
  if (!validName(topic) || typeof handler !== "function") throw new Error("A valid topic and handler are required.");
  const entry = { handler, owner: String(options.owner ?? "anonymous") };
  if (!listeners.has(topic)) listeners.set(topic, new Set());
  listeners.get(topic).add(entry);
  return () => {
    listeners.get(topic)?.delete(entry);
    if (!listeners.get(topic)?.size) listeners.delete(topic);
  };
}

function registerModule(id, descriptor = {}) {
  if (!validName(id)) throw new Error("Module ID is invalid.");
  const current = modules.get(id);
  const record = {
    id,
    title: String(descriptor.title ?? id),
    version: String(descriptor.version ?? "0.0.0"),
    apiVersion: Number(descriptor.apiVersion ?? 1),
    status: "registered",
    capabilities: [...new Set(Array.isArray(descriptor.capabilities) ? descriptor.capabilities : [])].filter(validName),
    registeredAt: current?.registeredAt ?? now(),
    updatedAt: now()
  };
  // Remove stale capability ownership before replacing a module descriptor.
  for (const owners of capabilities.values()) owners.delete(id);
  for (const [key, owners] of capabilities) if (!owners.size) capabilities.delete(key);
  modules.set(id, record);
  for (const capability of record.capabilities) {
    if (!capabilities.has(capability)) capabilities.set(capability, new Set());
    capabilities.get(capability).add(id);
  }
  publish("core.module.registered", record, { source: id });
  return clone(record);
}

function unregisterModule(id) {
  const record = modules.get(id);
  if (!record) return false;
  for (const owners of capabilities.values()) owners.delete(id);
  for (const [key, owners] of capabilities) if (!owners.size) capabilities.delete(key);
  modules.delete(id);
  publish("core.module.unregistered", { id }, { source: id });
  return true;
}

function setModuleStatus(id, status, details = {}) {
  const record = modules.get(id);
  if (!record) throw new Error("Module is not registered: " + id);
  record.status = String(status);
  record.updatedAt = now();
  record.details = clone(details);
  publish("core.module.status", record, { source: id });
  return clone(record);
}

function getModule(id) { return clone(modules.get(id) ?? null); }
function listModules() { return [...modules.values()].map(clone); }
function hasCapability(capability) { return (capabilities.get(capability)?.size ?? 0) > 0; }
function capabilityProviders(capability) { return [...(capabilities.get(capability) ?? [])]; }

function checkCompatibility({ moduleId, requiredApi = 1, minimumFoundry = 14, maximumFoundry = 14 } = {}) {
  for (const [label, value] of Object.entries({ requiredApi, minimumFoundry, maximumFoundry })) {
    if (!Number.isFinite(Number(value)) || Number(value) < 0) throw new TypeError(`${label} must be a non-negative number.`);
  }
  requiredApi = Number(requiredApi);
  minimumFoundry = Number(minimumFoundry);
  maximumFoundry = Number(maximumFoundry);
  if (maximumFoundry < minimumFoundry) throw new RangeError("maximumFoundry cannot be lower than minimumFoundry.");
  const generation = Number(game.release?.generation ?? 0);
  const result = {
    compatible: generation >= minimumFoundry && generation <= maximumFoundry && requiredApi <= Number(API_VERSION),
    moduleId: moduleId ?? null,
    coreApi: Number(API_VERSION),
    requiredApi: Number(requiredApi),
    foundryGeneration: generation,
    minimumFoundry,
    maximumFoundry
  };
  if (!result.compatible) report("warn", "compatibility-mismatch", "A module compatibility contract was not met.", result);
  return result;
}

function canGM() { return Boolean(game.user?.isGM); }
function canOwn(actor) { return Boolean(actor && game.user && actor.testUserPermission(game.user, "OWNER")); }
function canObserve(actor) { return Boolean(actor && game.user && actor.testUserPermission(game.user, "OBSERVER")); }
function requireGM(action = "perform this action") {
  if (!canGM()) throw new Error("A GM permission is required to " + action + ".");
  return true;
}
function visibleActorData(actor) {
  if (!actor) return null;
  if (canGM() || canOwn(actor)) return { id: actor.id, name: actor.name, type: actor.type, owned: true };
  if (canObserve(actor)) return { id: actor.id, name: actor.name, type: actor.type, owned: false };
  return null;
}

function getDiagnostics() { return clone(diagnostics); }
function clearDiagnostics() { requireGM("clear diagnostics"); diagnostics.length = 0; }
function discoverInstalledModules() {
  const found = [];
  for (const module of game.modules) {
    const item = { id: module.id, title: module.title, active: Boolean(module.active), version: module.version ?? null };
    found.push(item);
    if (module.id !== MODULE_ID && module.active) {
      const existing = modules.get(module.id);
      if (existing) setModuleStatus(module.id, "active", { installed: true, version: item.version });
    }
  }
  publish("core.environment.discovered", { modules: found }, { source: MODULE_ID });
  return found;
}


async function createActorRecord({ kind = "npc", name, img = null, folder = null, notes = "", data = {}, ownership = {}, prototypeToken = {}, flags = {} } = {}) {
  requireGM("create an Actor");
  const actorName = String(name ?? "").trim();
  if (!actorName) throw new Error("Actor name is required.");
  if (!["crawler", "npc"].includes(kind)) throw new Error("Actor kind must be crawler or npc.");
  const type = kind === "crawler" ? "pc" : "mob";
  const availableTypes = game.system?.documentTypes?.Actor ?? [];
  if (availableTypes.length && !availableTypes.includes(type)) throw new Error("The active DCC system does not expose the required Actor type: " + type + ".");
  const safeData = clone(data ?? {});
  const safeFlags = clone(flags ?? {});
  const actorData = {
    name: actorName,
    type,
    img: img || undefined,
    folder: folder || null,
    system: safeData,
    ownership: clone(ownership ?? {}),
    prototypeToken: { name: actorName, actorLink: true, ...clone(prototypeToken ?? {}) },
    flags: safeFlags
  };
  const actor = await Actor.create(actorData);
  if (!actor) throw new Error("Foundry did not create the Actor.");
  publish("core.actor.created", { actorId: actor.id, actorName: actor.name, actorType: actor.type, kind, createdBy: game.user.id }, { source: MODULE_ID });
  Hooks.callAll("dccCore:actorCreated", actor, { kind });
  return actor;
}

async function createCrawler(options = {}) {
  return createActorRecord({ ...options, kind: "crawler" });
}

async function createNPC(options = {}) {
  return createActorRecord({ ...options, kind: "npc" });
}

function listActorTypes() {
  const types = game.system?.documentTypes?.Actor ?? [];
  return [...types];
}

export function createCoreAPI() {
  return Object.freeze({
    id: MODULE_ID,
    version: "0.2.1",
    apiVersion: Number(API_VERSION),
    events: Object.freeze({ publish, subscribe }),
    registry: Object.freeze({
      register: registerModule, unregister: unregisterModule, setStatus: setModuleStatus,
      get: getModule, list: listModules, hasCapability, providers: capabilityProviders
    }),
    compatibility: Object.freeze({ check: checkCompatibility }),
    permissions: Object.freeze({ isGM: canGM, canOwn, canObserve, requireGM, visibleActorData }),
    diagnostics: Object.freeze({ get: getDiagnostics, clear: clearDiagnostics, report }),
    environment: Object.freeze({ discover: discoverInstalledModules }),
    actors: Object.freeze({ createCrawler, createNPC, listTypes: listActorTypes })
  });
}
