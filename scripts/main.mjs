import { createCoreAPI } from "./api.mjs";

const MODULE_ID = "dcc-core";

Hooks.once("init", () => {
  const api = createCoreAPI();
  game.dccCore = api;
  game.modules.get(MODULE_ID).api = api;
  console.info("DCC Core | API initialized (v" + api.version + ").");
  Hooks.callAll("dccCore:initialized", api);
});

Hooks.once("ready", () => {
  const api = game.dccCore;
  if (!api) {
    console.error("DCC Core | Public API was not initialized.");
    return;
  }
  api.registry.register(MODULE_ID, {
    title: "DCC Core",
    version: api.version,
    apiVersion: api.apiVersion,
    capabilities: ["core.events", "core.registry", "core.permissions", "core.diagnostics"]
  });
  api.registry.setStatus(MODULE_ID, "active");
  const installed = api.environment.discover();
  api.events.publish("core.ready", {
    systemId: game.system.id,
    foundryGeneration: game.release.generation,
    installedModuleCount: installed.length
  }, { source: MODULE_ID });
});
