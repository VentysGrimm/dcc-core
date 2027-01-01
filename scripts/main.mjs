import { createCoreAPI } from "./api.mjs";

const MODULE_ID = "dcc-core";

class CoreActorCreator extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "dcc-core-actor-creator", tag: "section", window: { title: "DCC CORE // ACTOR CREATOR", resizable: true }, position: { width: 520, height: 520 }, classes: ["dcc-core-creator"] };
  async _renderHTML() {
    const root = document.createElement("form"); root.className = "dcc-core-creator-form";
    root.innerHTML = "<p>Create a DCC crawler or non-player Actor using native system Actor types.</p><label>Actor kind<select name=\"kind\"><option value=\"npc\">NPC / Mob</option><option value=\"crawler\">Player Crawler</option></select></label><label>Name<input name=\"name\" maxlength=\"100\" required></label><label>Portrait URL (optional)<input name=\"img\" placeholder=\"icons/svg/mystery-man.svg\"></label><label>Folder<select name=\"folder\"><option value=\"\">No folder</option></select></label><label>GM notes<textarea name=\"notes\" rows=\"4\"></textarea></label><p class=\"hint\">Creates a PC Actor for crawlers and a Mob Actor for NPCs. Complete stats and features on the resulting sheet.</p><footer><button type=\"submit\">Create Actor</button></footer>";
    const folders = root.elements.folder;
    for (const folder of game.folders.filter(item => item.type === "Actor").sort((a, b) => a.name.localeCompare(b.name))) folders.add(new Option(folder.name, folder.id));
    root.addEventListener("submit", async event => {
      event.preventDefault(); if (!game.user.isGM) return ui.notifications.error("GM permission required.");
      const form = new FormData(root), kind = String(form.get("kind")), name = String(form.get("name") ?? "").trim();
      if (!name) return ui.notifications.warn("Enter an Actor name.");
      const options = { name, img: String(form.get("img") ?? "").trim() || null, folder: String(form.get("folder") ?? "") || null, data: { details: { biography: { value: String(form.get("notes") ?? "") } } } };
      try { const actor = kind === "crawler" ? await game.dccCore.actors.createCrawler(options) : await game.dccCore.actors.createNPC(options); ui.notifications.info("Created " + actor.name + "."); actor.sheet?.render(true); this.close(); }
      catch (error) { ui.notifications.error("Actor creation failed: " + error.message); }
    });
    return root;
  }
}

Hooks.once("init", () => {
  const api = createCoreAPI();
  game.dccCore = api;
  game.modules.get(MODULE_ID).api = api;
  game.settings.registerMenu(MODULE_ID, "actorCreator", { name: "Crawler / NPC Creator", label: "Open Actor Creator", hint: "Create a player crawler or NPC / Mob Actor.", icon: "fas fa-user-plus", type: CoreActorCreator, restricted: true });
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
    capabilities: ["core.events", "core.registry", "core.permissions", "core.diagnostics", "core.actor-creation"]
  });
  api.registry.setStatus(MODULE_ID, "active");
  const installed = api.environment.discover();
  api.events.publish("core.ready", {
    systemId: game.system.id,
    foundryGeneration: game.release.generation,
    installedModuleCount: installed.length
  }, { source: MODULE_ID });
});
