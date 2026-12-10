/**
 * E2E: official Map picker lists every KNOWN_MAPS entry (incl. Dragontopia) with art,
 * and create can select Dragontopia_WP.
 *
 * Usage: npm run build && npm run e2e:official-maps
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SERVER_CARD } = require("./e2e-dom-hooks.cjs");
const { ADMIN_PASSWORD, leaveWorkspaceToServers, uniquePorts, runElectronSuite } = require("./e2e-server-fixture.cjs");
const { pickPathField } = require("./e2e-launch.cjs");

/**
 * Parse `KNOWN_MAP_OPTIONS` from the TypeScript catalog so E2E stays in lockstep
 * with `src/shared/asa/known-maps.ts` (no second hard-coded label list).
 */
function loadOfficialMapOptions() {
  const catalogPath = path.join(__dirname, "..", "src", "shared", "asa", "known-maps.ts");
  const source = fs.readFileSync(catalogPath, "utf8");
  const entries = [];
  for (const match of source.matchAll(/\{\s*id:\s*"(?<id>[^"]+)",\s*label:\s*"(?<label>[^"]+)"\s*\}/g)) {
    entries.push({ id: match.groups.id, label: match.groups.label });
  }
  assert.ok(entries.length > 0, `no map entries parsed from ${catalogPath}`);
  return entries;
}

const OFFICIAL_MAP_OPTIONS = loadOfficialMapOptions();
const DRAGONTOPIA = OFFICIAL_MAP_OPTIONS.find((entry) => entry.id === "Dragontopia_WP");
assert.ok(DRAGONTOPIA, "known-maps.ts must include Dragontopia_WP");
const FIRST_OFFICIAL = OFFICIAL_MAP_OPTIONS[0];

runElectronSuite("official-maps", async ({ app, page, serversDir, runId }) => {
  const serverName = `E2E-Dragon-${runId}`;
  const installDir = path.join(serversDir, "base");
  const ports = uniquePorts();

  await page.getByRole("button", { name: "New server" }).first().click();
  await page.getByRole("heading", { name: "New server" }).waitFor({
    state: "visible",
    timeout: 10000,
  });

  const mapCombobox = page.getByRole("combobox", { name: "Map" });
  await mapCombobox.click();
  // Mantine Combobox options are not always wrapped in a listbox role.
  const firstOfficial = page.getByRole("option", { name: FIRST_OFFICIAL.label, exact: true });
  await firstOfficial.waitFor({ state: "visible", timeout: 10000 });

  for (const entry of OFFICIAL_MAP_OPTIONS) {
    const option = page.getByRole("option", { name: entry.label, exact: true });
    await option.waitFor({ state: "visible", timeout: 5000 });
    const art = option.locator("img");
    assert.equal(await art.count(), 1, `official map art missing for ${entry.label}`);
  }

  await page.getByRole("option", { name: DRAGONTOPIA.label, exact: true }).click();
  await page.getByRole("option", { name: DRAGONTOPIA.label, exact: true }).waitFor({
    state: "hidden",
    timeout: 5000,
  });
  await expectTriggerShows(mapCombobox, DRAGONTOPIA.label);

  await page.getByRole("textbox", { name: /^Name$/ }).fill(serverName);
  await page.getByRole("textbox", { name: /^Session name$/ }).fill(`Session ${serverName}`);
  await pickPathField(app, page, "Base folder", installDir);
  await page.getByLabel("Game port").fill(String(ports.game));
  await page.getByLabel("Query port").fill(String(ports.query));
  await page.getByLabel("RCON port").fill(String(ports.rcon));
  await page.locator("input[type='password']").last().fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Create server" }).click();

  const later = page.getByRole("button", { name: /^Later$/i });
  try {
    await later.waitFor({ state: "visible", timeout: 8000 });
    await later.click();
  } catch {
    // First-server prompt is not shown on every create.
  }

  await leaveWorkspaceToServers(page);

  const card = page.locator(SERVER_CARD, { has: page.getByText(serverName, { exact: true }) }).first();
  await card.waitFor({ state: "visible", timeout: 15000 });
  await card.getByText(DRAGONTOPIA.label, { exact: true }).waitFor({ state: "visible", timeout: 5000 });
});

async function expectTriggerShows(combobox, title) {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    const text = ((await combobox.textContent()) ?? "").replace(/\s+/g, " ").trim();
    if (text.includes(title)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Map trigger did not show "${title}"`);
}
