import test from "node:test";
import assert from "node:assert/strict";
import { createCoreAPI } from "../scripts/api.mjs";

function setup({ isGM = true, generation = 14, actorTypes = ["pc", "mob"] } = {}) {
  const hookEvents = [];
  globalThis.foundry = {
    utils: {
      deepClone: value => value === undefined ? undefined : structuredClone(value),
      randomID: () => "correlation-test"
    }
  };
  globalThis.Hooks = { callAll: (...args) => hookEvents.push(args) };
  globalThis.game = {
    user: { id: "user-1", isGM },
    release: { generation },
    system: { documentTypes: { Actor: actorTypes } },
    modules: []
  };
  globalThis.Actor = {
    create: async data => ({ id: "actor-1", name: data.name, type: data.type, data })
  };
  return { api: createCoreAPI(), hookEvents };
}

test("publishes cloned, versioned namespaced events to subscribers", () => {
  const { api } = setup();
  const received = [];
  const source = { nested: { value: 1 } };
  const unsubscribe = api.events.subscribe("dcc.test.changed", event => received.push(event));
  const event = api.events.publish("dcc.test.changed", source, { source: "dcc-test", version: 2 });
  source.nested.value = 99;
  assert.equal(event.version, 2);
  assert.equal(event.source, "dcc-test");
  assert.equal(received[0].payload.nested.value, 1);
  assert.equal(received[0].correlationId, "correlation-test");
  unsubscribe();
  api.events.publish("dcc.test.changed", {});
  assert.equal(received.length, 1);
});

test("rejects invalid event topics and versions", () => {
  const { api } = setup();
  assert.throws(() => api.events.publish("bad topic"), /namespaced/);
  assert.throws(() => api.events.publish("dcc.test", {}, { version: 0 }), /positive integer/);
});

test("isolates failing event handlers and records diagnostics", () => {
  const { api } = setup();
  api.events.subscribe("dcc.test.failure", () => { throw new Error("handler exploded"); });
  api.events.publish("dcc.test.failure");
  assert.equal(api.diagnostics.get().at(-1).code, "event-handler-failed");
});

test("re-registering a module removes stale capability ownership", () => {
  const { api } = setup();
  api.registry.register("dcc-example", { capabilities: ["example.old"] });
  api.registry.register("dcc-example", { capabilities: ["example.new"] });
  assert.equal(api.registry.hasCapability("example.old"), false);
  assert.deepEqual(api.registry.providers("example.new"), ["dcc-example"]);
  assert.equal(api.registry.get("dcc-example").capabilities[0], "example.new");
  assert.equal(api.registry.unregister("dcc-example"), true);
  assert.equal(api.registry.unregister("dcc-example"), false);
});

test("compatibility validates Foundry and Core API ranges", () => {
  const { api } = setup({ generation: 14 });
  assert.equal(api.compatibility.check({ requiredApi: 1 }).compatible, true);
  assert.equal(api.compatibility.check({ requiredApi: 2 }).compatible, false);
  assert.throws(() => api.compatibility.check({ minimumFoundry: 15, maximumFoundry: 14 }), /maximumFoundry/);
});

test("permission helpers gate GM-only operations and filter actor visibility", () => {
  const actor = { id: "a1", name: "Visible", type: "pc", testUserPermission: (_user, level) => level === "OBSERVER" };
  const player = setup({ isGM: false }).api;
  assert.equal(player.permissions.canObserve(actor), true);
  assert.equal(player.permissions.visibleActorData(actor).owned, false);
  assert.throws(() => player.permissions.requireGM("create an Actor"), /GM permission/);
  assert.throws(() => player.diagnostics.clear(), /GM permission/);
});

test("creates crawler and NPC using native Actor types and publishes creation event", async () => {
  const { api, hookEvents } = setup();
  const crawler = await api.actors.createCrawler({ name: "Carl" });
  const npc = await api.actors.createNPC({ name: "Goblin" });
  assert.equal(crawler.type, "pc");
  assert.equal(npc.type, "mob");
  assert.equal(api.actors.listTypes().includes("mob"), true);
  assert.ok(hookEvents.some(args => args[0] === "dccCore:actorCreated"));
});

test("rejects invalid Actor creation requests and missing system types", async () => {
  const { api } = setup();
  await assert.rejects(api.actors.createCrawler({ name: " " }), /name is required/);
  const missing = setup({ actorTypes: ["pc"] }).api;
  await assert.rejects(missing.actors.createNPC({ name: "Mob" }), /does not expose/);
});
