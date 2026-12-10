/**
 * E2E: Configuration → INI Files pin control and Pinned segment (#511).
 *
 * Usage: npm run build && npm run e2e:ini-pins
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { openWorkspaceTab } = require("./e2e-launch.cjs");
const {
  createServer,
  leaveWorkspaceToServers,
  openServerFromOverview,
  uniquePorts,
  runElectronSuite,
} = require("./e2e-server-fixture.cjs");

runElectronSuite("ini-pins", async ({ app, page, serversDir, runId }) => {
  const serverName = `E2E-Pins-${runId}`;
  const installDir = path.join(serversDir, "base");
  const ports = uniquePorts();

  await createServer(app, page, serverName, installDir, ports);
  await leaveWorkspaceToServers(page);
  await openServerFromOverview(page, serverName);
  await openWorkspaceTab(page, "INI Files");
  await page.locator("[data-configuration-editor]").waitFor({ state: "visible", timeout: 15000 });

  const fileNav = page.getByRole("radiogroup", { name: "INI file" });
  await fileNav.getByText("GameUserSettings.ini", { exact: true }).click();

  const search = page.getByPlaceholder(/Search settings/i);
  await search.fill("DifficultyOffset");
  const row = page.locator('[data-ini-setting-key="DifficultyOffset"]').first();
  await row.waitFor({ state: "visible", timeout: 10000 });

  const pin = row.locator("[data-ini-row-pin]");
  await pin.click();
  await page.waitForFunction(
    () => document.querySelector('[data-ini-setting-key="DifficultyOffset"][data-ini-row-pinned="true"]') !== null,
    null,
    { timeout: 5000 },
  );

  await fileNav.getByText("Pinned", { exact: true }).click();
  const pinnedRow = page.locator('[data-ini-setting-key="DifficultyOffset"]').first();
  await pinnedRow.waitFor({ state: "visible", timeout: 5000 });
  assert.equal(await pinnedRow.getAttribute("data-ini-row-pinned"), "true");
  assert.equal(await pinnedRow.locator('[data-ini-row-file-badge="GUS"]').count(), 1);

  await pinnedRow.locator("[data-ini-row-pin]").click();
  await page.waitForFunction(
    () => document.querySelector('[data-ini-setting-key="DifficultyOffset"]') === null,
    null,
    { timeout: 5000 },
  );

  await fileNav.getByText("GameUserSettings.ini", { exact: true }).click();
  await search.fill("DifficultyOffset");
  const unpinned = page.locator('[data-ini-setting-key="DifficultyOffset"]').first();
  await unpinned.waitFor({ state: "visible", timeout: 10000 });
  assert.notEqual(await unpinned.getAttribute("data-ini-row-pinned"), "true");
});
