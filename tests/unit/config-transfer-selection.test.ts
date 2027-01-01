import { describe, expect, it } from "vitest";
import {
  assertConfigTransferSelection,
  composeStructuredLaunchArgs,
  configTransferSelectionHasWork,
  CONFIG_TRANSFER_EXCLUSIVE_JOIN_WARNING,
  emptyConfigTransferSelection,
  launchTokensEnableExclusiveJoin,
} from "@shared/ini/config-transfer";

describe("config transfer selection (#640)", () => {
  it("starts with the new categories off", () => {
    const selection = emptyConfigTransferSelection();
    expect(selection.crashRecovery).toBe(false);
    expect(selection.maintenanceSchedule).toBe(false);
    expect(selection.asaApi).toBe(false);
    expect(selection.maxPlayers).toBe(false);
    expect(configTransferSelectionHasWork(selection)).toBe(false);
  });

  it("treats each new category as work", () => {
    expect(configTransferSelectionHasWork({ ...emptyConfigTransferSelection(), crashRecovery: true })).toBe(true);
    expect(configTransferSelectionHasWork({ ...emptyConfigTransferSelection(), maintenanceSchedule: true })).toBe(true);
    expect(configTransferSelectionHasWork({ ...emptyConfigTransferSelection(), asaApi: true })).toBe(true);
    expect(configTransferSelectionHasWork({ ...emptyConfigTransferSelection(), maxPlayers: true })).toBe(true);
  });

  it("defaults missing legacy fields to off", () => {
    const selection = assertConfigTransferSelection({
      gameUserSettings: { enabled: false },
      game: { enabled: false },
      mods: { enabled: false },
      extraArgs: { enabled: false },
      backupPolicy: false,
      passwords: false,
    });
    expect(selection.crashRecovery).toBe(false);
    expect(selection.maxPlayers).toBe(false);
  });

  it("keeps opted-in new categories", () => {
    const selection = assertConfigTransferSelection({
      ...emptyConfigTransferSelection(),
      crashRecovery: true,
      maintenanceSchedule: 1,
      asaApi: true,
      maxPlayers: true,
    });
    expect(selection.crashRecovery).toBe(true);
    expect(selection.maintenanceSchedule).toBe(true);
    expect(selection.asaApi).toBe(true);
    expect(selection.maxPlayers).toBe(true);
  });
});

describe("config transfer launch compose (#640)", () => {
  it("overlays structured launch ids on merge and replaces on replace", () => {
    const source = { exclusivejoin: { enabled: true } };
    const target = { nobattleye: { enabled: true } };
    expect(composeStructuredLaunchArgs(source, target, "merge")).toEqual({
      nobattleye: { enabled: true },
      exclusivejoin: { enabled: true },
    });
    expect(composeStructuredLaunchArgs(source, target, "replace")).toEqual(source);
  });

  it("detects exclusive join in composed launch tokens", () => {
    expect(launchTokensEnableExclusiveJoin(["-NoBattlEye"])).toBe(false);
    expect(launchTokensEnableExclusiveJoin(["-exclusivejoin"])).toBe(true);
    expect(launchTokensEnableExclusiveJoin(["?ExclusiveJoin"])).toBe(true);
    expect(CONFIG_TRANSFER_EXCLUSIVE_JOIN_WARNING).toContain("PlayersExclusiveJoinList.txt");
  });
});
