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

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
}


class CoreDashboard extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "dcc-core-dashboard",
    tag: "section",
    window: { title: "DCC CORE // SYSTEM STATUS", resizable: true },
    position: { width: 680, height: 620 },
    classes: ["dcc-core-dashboard"]
  };

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "dcc-core-dashboard-content";
    const toolbar = document.createElement("div");
    toolbar.className = "dcc-core-dashboard-toolbar";
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.textContent = "Refresh status";
    refresh.addEventListener("click", () => this.render());
    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear diagnostics";
    clear.disabled = !game.user.isGM;
    clear.addEventListener("click", () => {
      try { game.dccCore.diagnostics.clear(); this.render(); }
      catch (error) { ui.notifications.error(error.message); }
    });
    toolbar.append(refresh, clear);
    root.append(toolbar);

    const modulesHeading = document.createElement("h3");
    modulesHeading.textContent = "Registered modules";
    root.append(modulesHeading);
    const modules = document.createElement("div");
    modules.className = "dcc-core-module-list";
    for (const item of game.dccCore.registry.list()) {
      const row = document.createElement("article");
      row.className = "dcc-core-module-row";
      const name = document.createElement("strong");
      name.textContent = item.title;
      const meta = document.createElement("span");
      meta.textContent = item.id + " · v" + item.version + " · API " + item.apiVersion;
      const status = document.createElement("b");
      status.textContent = item.status;
      status.dataset.status = item.status;
      row.append(name, meta, status);
      if (item.capabilities.length) {
        const capabilities = document.createElement("small");
        capabilities.textContent = "Capabilities: " + item.capabilities.join(", ");
        row.append(capabilities);
      }
      modules.append(row);
    }
    if (!modules.childElementCount) modules.textContent = "No feature modules have registered with DCC Core yet.";
    root.append(modules);

    const diagnosticsHeading = document.createElement("h3");
    diagnosticsHeading.textContent = "Diagnostics";
    root.append(diagnosticsHeading);
    const diagnostics = document.createElement("div");
    diagnostics.className = "dcc-core-diagnostic-list";
    const entries = game.dccCore.diagnostics.get().slice(-100).reverse();
    for (const item of entries) {
      const row = document.createElement("article");
      row.className = "dcc-core-diagnostic";
      row.dataset.level = item.level;
      const heading = document.createElement("strong");
      heading.textContent = item.level.toUpperCase() + " · " + item.code;
      const message = document.createElement("p");
      message.textContent = item.message;
      const time = document.createElement("small");
      time.textContent = new Date(item.at).toLocaleString();
      row.append(heading, message, time);
      diagnostics.append(row);
    }
    if (!diagnostics.childElementCount) diagnostics.textContent = "No diagnostics recorded.";
    root.append(diagnostics);
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
}

Hooks.once("init", () => {
  const api = createCoreAPI();
  game.dccCore = api;
  game.modules.get(MODULE_ID).api = api;
  game.settings.registerMenu(MODULE_ID, "dashboard", { name: "Core Dashboard", label: "Open Core Dashboard", hint: "Inspect registered DCC modules, capabilities and diagnostics.", icon: "fas fa-network-wired", type: CoreDashboard, restricted: true });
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
