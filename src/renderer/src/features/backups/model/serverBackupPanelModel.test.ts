import { describe, expect, it } from "vitest";
import { formatBackupHistoryTitle, formatBackupTypeLabel } from "./serverBackupPanelModel";
import type { BackupRecord } from "@shared/types";

const base: BackupRecord = {
  id: "bk-1",
  serverId: "srv-1",
  type: "scheduled",
  kind: "world",
  path: "C:/backups/world-2026.zip",
  sizeBytes: 1,
  status: "completed",
  createdAt: "2026-09-14T00:00:00.000Z",
  completedAt: "2026-09-14T00:01:00.000Z",
  notes: null,
  mapToken: "TheIsland_WP",
  isProtected: false,
  operatorNote: "",
  diskMissing: false,
};

describe("serverBackupPanelModel labels", () => {
  it("pairs a friendly map name with the backup reason", () => {
    expect(formatBackupTypeLabel("pre_stop")).toBe("Before stop");
    expect(formatBackupHistoryTitle(base)).toBe("The Island · Scheduled");
    expect(
      formatBackupHistoryTitle({
        ...base,
        id: "bk-ini",
        type: "ini_save",
        kind: "ini",
        path: "C:/backups/ini.zip",
        mapToken: null,
      }),
    ).toBe("INI save");
  });
});
