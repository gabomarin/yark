import { describe, expect, it } from "vitest";
import { formatBackupFileStamp } from "@shared/backups/backup-file-stamp";

describe("formatBackupFileStamp", () => {
  it("formats a compact local YYYYMMDD-HHmmss stamp", () => {
    expect(formatBackupFileStamp("2026-01-02T15:04:05.678Z")).toMatch(/^\d{8}-\d{6}$/);
  });
});
