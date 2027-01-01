import { describe, expect, it } from "vitest";
import { emptyConfigTransferSelection } from "@shared/ini/config-transfer";
import { defaultCrashRecoveryPolicy } from "@shared/crash-recovery/crash-recovery-policy";
import { defaultMaintenancePolicy } from "@shared/maintenance/maintenance-policy";
import type { BackupPolicy, ServerProfile } from "@shared/types";
import {
  buildConfigTransferProfileDiff,
  buildTransferredProfileInput,
  composedLaunchEnablesExclusiveJoin,
  crashRecoverySnapshot,
  profileTransferFingerprint,
} from "@backend/domains/config/config-transfer-support";

function profile(overrides: Partial<ServerProfile> = {}): ServerProfile {
  return {
    id: "srv-1",
    name: "Island",
    map: "TheIsland_WP",
    installDir: "C:\\asa\\island",
    enabled: true,
    autoStart: false,
    useAsaApi: false,
    useAsaApiLoader: false,
    sessionName: "Island",
    maxPlayers: 70,
    gamePort: 7777,
    queryPort: 27015,
    rconPort: 27020,
    serverPassword: null,
    adminPassword: "admin1234",
    clusterId: null,
    clusterDir: null,
    extraArgs: [],
    mods: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function backupPolicy(serverId: string): BackupPolicy {
  return {
    serverId,
    enabled: false,
    intervalMinutes: 60,
    retainCountWorld: 20,
    retainCountPlayers: 20,
    retainCountIni: 10,
    backupDir: null,
    protectNewManualWorld: false,
    protectNewManualIni: false,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("config transfer support (#640)", () => {
  it("copies max players 0 and AsaApi flags without changing identity", () => {
    const source = profile({
      id: "src",
      name: "Source",
      sessionName: "SourceSession",
      maxPlayers: 0,
      useAsaApi: true,
      useAsaApiLoader: true,
      gamePort: 7777,
    });
    const target = profile({
      id: "dst",
      name: "Target",
      sessionName: "TargetSession",
      maxPlayers: 40,
      gamePort: 7778,
    });
    const selection = { ...emptyConfigTransferSelection(), maxPlayers: true, asaApi: true };
    const next = buildTransferredProfileInput(source, target, selection);
    expect(next.maxPlayers).toBe(0);
    expect(next.useAsaApi).toBe(true);
    expect(next.useAsaApiLoader).toBe(true);
    expect(next.name).toBe("Target");
    expect(next.sessionName).toBe("TargetSession");
    expect(next.gamePort).toBe(7778);
  });

  it("includes max players and AsaApi flags in the profile fingerprint", () => {
    const base = profile();
    expect(profileTransferFingerprint(profile({ maxPlayers: 0 }))).not.toBe(profileTransferFingerprint(base));
    expect(profileTransferFingerprint(profile({ useAsaApi: true }))).not.toBe(profileTransferFingerprint(base));
  });

  it("detects exclusive join from extra args or structured launch options", () => {
    const target = profile({ extraArgs: ["-NoBattlEye"] });
    const extraSource = profile({ extraArgs: ["-exclusivejoin"] });
    const structuredSource = profile({
      extraArgs: [],
      structuredLaunchArgs: { exclusivejoin: { enabled: true } },
    });
    const extraSelection = {
      ...emptyConfigTransferSelection(),
      extraArgs: { enabled: true, strategy: "replace" as const },
    };
    expect(composedLaunchEnablesExclusiveJoin(extraSource, target, extraSelection)).toBe(true);
    expect(composedLaunchEnablesExclusiveJoin(structuredSource, target, extraSelection)).toBe(true);
    expect(
      composedLaunchEnablesExclusiveJoin(extraSource, target, {
        ...emptyConfigTransferSelection(),
        extraArgs: { enabled: false, strategy: "merge" },
      }),
    ).toBe(false);
  });

  it("snapshots crash recovery knobs without the target retry budget", () => {
    const policy = {
      ...defaultCrashRecoveryPolicy("srv-1", "2026-01-01T00:00:00.000Z"),
      enabled: true,
      maxAttempts: 5,
      attempts: 2,
      paused: true,
      lastFailureReason: "seeded crash",
    };
    expect(crashRecoverySnapshot(policy)).toEqual({
      enabled: true,
      maxAttempts: 5,
      backoffSeconds: 30,
      stabilitySeconds: 600,
    });
  });

  it("previews max players and crash recovery as source → target", () => {
    const source = profile({ id: "src", maxPlayers: 0 });
    const target = profile({ id: "dst", maxPlayers: 70 });
    const selection = { ...emptyConfigTransferSelection(), maxPlayers: true, crashRecovery: true };
    const sourceCrash = {
      ...defaultCrashRecoveryPolicy("src", "2026-01-01T00:00:00.000Z"),
      enabled: true,
      maxAttempts: 5,
    };
    const targetCrash = defaultCrashRecoveryPolicy("dst", "2026-01-01T00:00:00.000Z");
    const diff = buildConfigTransferProfileDiff(
      source,
      target,
      selection,
      backupPolicy("src"),
      backupPolicy("dst"),
      sourceCrash,
      targetCrash,
      defaultMaintenancePolicy("src", "2026-01-01T00:00:00.000Z"),
      defaultMaintenancePolicy("dst", "2026-01-01T00:00:00.000Z"),
    );
    expect(diff.maxPlayers).toEqual({ before: 70, after: 0 });
    expect(diff.crashRecovery?.after.enabled).toBe(true);
    expect(diff.crashRecovery?.after.maxAttempts).toBe(5);
    expect(diff.asaApi).toBeNull();
  });
});
