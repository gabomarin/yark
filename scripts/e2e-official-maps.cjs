/**
 * E2E: official Map picker lists every KNOWN_MAPS entry (incl. Dragontopia) with art,
 * and create can select Dragontopia_WP.
 *
 * Usage: npm run build && npm run e2e:official-maps
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { SERVER_CARD } = require("./e2e-dom-hooks.cjs");
const { ADMIN_PASSWORD, leaveWorkspaceToServers, uniquePorts, runElectronSuite } = require("./e2e-server-fixture.cjs");
const { pickPathField } = require("./e2e-launch.cjs");

/** Keep in sync with `KNOWN_MAP_OPTIONS` in `src/shared/types.ts`. */
const OFFICIAL_MAP_LABELS = [
  "The Island",
  "Scorched Earth",
  "The Center",
  "Aberration",
  "Extinction",
  "Ragnarok",
  "Astraeos",
  "Genesis",
  "Lost Colony",
  "Valguero",
  "Dragontopia",
];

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
  const firstOfficial = page.getByRole("option", { name: "The Island", exact: true });
  await firstOfficial.waitFor({ state: "visible", timeout: 10000 });

  for (const label of OFFICIAL_MAP_LABELS) {
    const option = page.getByRole("option", { name: label, exact: true });
    await option.waitFor({ state: "visible", timeout: 5000 });
    const art = option.locator("img");
    assert.equal(await art.count(), 1, `official map art missing for ${label}`);
  }

  await page.getByRole("option", { name: "Dragontopia", exact: true }).click();
  await page
    .getByRole("option", { name: "Dragontopia", exact: true })
    .waitFor({ state: "hidden", timeout: 5000 })
    .catch(() => {});
  await expectTriggerShows(mapCombobox, "Dragontopia");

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
  await card.getByText("Dragontopia", { exact: true }).waitFor({ state: "visible", timeout: 5000 });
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
