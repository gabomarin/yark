import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  assertConfigTransferSelection,
  CONFIG_TRANSFER_EXCLUSIVE_JOIN_WARNING,
  configTransferSelectionHasWork,
  type ConfigTransferSelection,
} from "@shared/ini/config-transfer";
import type {
  BackupPolicy,
  ConfigTransferCommitResult,
  ConfigTransferDescribeResult,
  ConfigTransferPreview,
  CrashRecoveryPolicy,
  MaintenancePolicy,
  ServerIniPayload,
  ServerProfile,
  ServerStatus,
} from "@shared/types";
import type { InstanceLockManager } from "../../orchestration/instance-lock-manager";
import type { ServerRepository } from "../../infra/db/server-repository";
import type { CrashRecoveryRepository } from "../../infra/db/crash-recovery-repository";
import type { MaintenanceRepository } from "../../infra/db/maintenance-repository";
import type { BackupService } from "../backups/backup-service";
import type { CrashRecoveryService } from "../crash-recovery/crash-recovery-service";
import type { InstanceService } from "../instances/instance-service";
import type { MaintenanceService } from "../maintenance/maintenance-service";
import { asaApiStartFilesReady } from "../asa-api/asa-api-inject";
import { finalizeClusterIniApplyPreview } from "./ini-compose";
import { buildIniPreview } from "./ini-preview";
import type { IniService } from "./ini-service";
import { composeIniPayloadFromSelection, profileToIniIdentity } from "./ini-selection-compose";
import { listIniUiCategoryTree } from "@shared/ini/ini-ui-category-tree";
import { buildStructuredLaunchArgList } from "@shared/asa/structured-launch-options";
import {
  backupPolicyWriteFromSnapshot,
  buildConfigTransferProfileDiff,
  buildTransferredProfileInput,
  composedLaunchEnablesExclusiveJoin,
  crashRecoveryFingerprint,
  crashRecoverySnapshot,
  hashParts,
  maintenanceFingerprint,
  maintenanceSnapshot,
  maintenanceWriteFromPolicy,
  maintenanceWriteFromSnapshot,
  policyFingerprint,
  profileInputFromSnapshot,
  profileNeedsTransferWrite,
  profileTransferFingerprint,
} from "./config-transfer-support";

export interface ServerRuntimeStatusReader {
  getStatus(serverId: string): { status: ServerStatus };
}

function assertStopped(status: ServerStatus, serverName: string): void {
  if (status !== "stopped") {
    throw new Error(`Server “${serverName}” must be stopped before configuration copy (status: ${status})`);
  }
}

/**
 * One-shot selective configuration copy between profiles (#95).
 * Not sync — no persistent source/target relationship.
 */
export class ConfigTransferService {
  constructor(
    private readonly servers: ServerRepository,
    private readonly instances: InstanceService,
    private readonly ini: IniService,
    private readonly locks: InstanceLockManager,
    private readonly backups: BackupService,
    private readonly runtime: ServerRuntimeStatusReader,
    private readonly crashRecoveryRepo: CrashRecoveryRepository,
    private readonly crashRecovery: CrashRecoveryService,
    private readonly maintenanceRepo: MaintenanceRepository,
    private readonly maintenance: MaintenanceService,
  ) {}

  async describeSource(sourceId: string): Promise<ConfigTransferDescribeResult> {
    const source = this.requireServer(sourceId);
    const snapshot = await this.ini.readServerIni(sourceId);
    const crash = this.readCrashPolicy(sourceId);
    const maintenance = this.readMaintenancePolicy(sourceId);
    return {
      sourceId,
      sourceName: source.name,
      sourceStatus: this.runtime.getStatus(sourceId).status,
      gameUserSettings: listIniUiCategoryTree(snapshot.payload.gameUserSettings, "gameUserSettings", {
        excludeOwnedGusKeys: true,
      }),
      game: listIniUiCategoryTree(snapshot.payload.game, "game"),
      mods: source.mods,
      disabledMods: source.disabledMods ?? [],
      extraArgs: source.extraArgs,
      structuredLaunchArgs: buildStructuredLaunchArgList(source.structuredLaunchArgs),
      hasPasswords: Boolean(
        (source.adminPassword?.trim().length ?? 0) > 0 || (source.serverPassword?.trim().length ?? 0) > 0,
      ),
      maxPlayers: source.maxPlayers,
      useAsaApi: source.useAsaApi === true,
      useAsaApiLoader: source.useAsaApiLoader === true,
      crashRecovery: crashRecoverySnapshot(crash),
      maintenanceSchedule: maintenanceSnapshot(maintenance),
    };
  }

  async preview(sourceId: string, targetId: string, rawSelection: unknown): Promise<ConfigTransferPreview> {
    const selection = assertConfigTransferSelection(rawSelection);
    if (!configTransferSelectionHasWork(selection)) {
      throw new Error("Select at least one configuration category to copy");
    }
    if (sourceId === targetId) {
      throw new Error("Source and target must be different servers");
    }

    const source = this.requireServer(sourceId);
    const target = this.requireServer(targetId);
    assertStopped(this.runtime.getStatus(targetId).status, target.name);

    const ctx = await this.loadTransferContext(sourceId, targetId);
    const composed = this.composePayload(source, target, ctx.sourceIni.payload, ctx.targetIni.payload, selection);
    const iniPreview = finalizeClusterIniApplyPreview(buildIniPreview(ctx.targetIni.payload, composed.ini));
    const fingerprint = this.buildFingerprint(source, target, selection, ctx);

    return {
      sourceId,
      targetId,
      sourceName: source.name,
      targetName: target.name,
      sourceStatus: this.runtime.getStatus(sourceId).status,
      targetStatus: this.runtime.getStatus(targetId).status,
      fingerprint,
      selection,
      iniPreview,
      profileDiff: this.buildProfileDiff(source, target, selection, ctx),
      warnings: await this.buildWarnings(source, target, selection),
    };
  }

  async commit(
    sourceId: string,
    targetId: string,
    rawSelection: unknown,
    fingerprint: string,
  ): Promise<ConfigTransferCommitResult> {
    const selection = assertConfigTransferSelection(rawSelection);
    if (!configTransferSelectionHasWork(selection)) {
      throw new Error("Select at least one configuration category to copy");
    }
    if (sourceId === targetId) {
      throw new Error("Source and target must be different servers");
    }
    if (typeof fingerprint !== "string" || fingerprint.trim().length === 0) {
      throw new Error("Preview fingerprint is required");
    }

    const source = this.requireServer(sourceId);

    return this.locks.withLock(targetId, "config-transfer", async () => {
      const target = this.requireServer(targetId);
      assertStopped(this.runtime.getStatus(targetId).status, target.name);

      const ctx = await this.loadTransferContext(sourceId, targetId);
      const freshFingerprint = this.buildFingerprint(source, target, selection, ctx);
      if (freshFingerprint !== fingerprint.trim()) {
        throw new Error("Configuration changed since preview — regenerate the preview and try again");
      }

      const composed = this.composePayload(source, target, ctx.sourceIni.payload, ctx.targetIni.payload, selection);
      const iniPreview = finalizeClusterIniApplyPreview(buildIniPreview(ctx.targetIni.payload, composed.ini));
      if (!iniPreview.valid) {
        throw new Error(`Invalid INI: ${iniPreview.issues.map((i) => `${i.fileKey}: ${i.message}`).join(" | ")}`);
      }

      const profileSnapshot = { ...target };
      const { backupId, snapshotDir } = await this.createPreCopySnapshot(targetId, ctx.targetIni, ctx);

      try {
        // INI first: instances.update syncs owned keys to GUS asynchronously and
        // must not race-clobber rates written by this transfer.
        if (selection.gameUserSettings.enabled || selection.game.enabled) {
          await this.writeIniPayload(ctx.targetIni, composed.ini, selection);
        }

        if (profileNeedsTransferWrite(selection)) {
          this.instances.update(targetId, buildTransferredProfileInput(source, target, selection));
        }

        if (selection.backupPolicy) {
          this.backups.setPolicy(targetId, {
            ...backupPolicyWriteFromSnapshot(ctx.sourcePolicy),
            // Keep the target's backup root — never inherit the source path.
            backupDir: ctx.targetPolicy.backupDir,
          });
        }

        if (selection.crashRecovery) {
          this.crashRecovery.setPolicy(targetId, {
            enabled: ctx.sourceCrash.enabled,
            maxAttempts: ctx.sourceCrash.maxAttempts,
            backoffSeconds: ctx.sourceCrash.backoffSeconds,
            stabilitySeconds: ctx.sourceCrash.stabilitySeconds,
            paused: ctx.targetCrash.paused,
          });
        }

        if (selection.maintenanceSchedule) {
          await this.maintenance.setPolicy(targetId, maintenanceWriteFromPolicy(ctx.sourceMaintenance));
        }
      } catch (error) {
        await this.rollbackTarget(
          targetId,
          profileSnapshot,
          ctx.targetPolicy,
          ctx.targetCrash,
          ctx.targetMaintenance,
          ctx.targetIni,
          snapshotDir,
          selection,
        );
        throw new Error(
          `Configuration copy failed; previous target settings restored${
            backupId !== null ? ` (backup ${backupId})` : ""
          }${snapshotDir !== null ? ` (snapshot ${snapshotDir})` : ""}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      this.servers.addEvent(
        targetId,
        "server_updated",
        "info",
        `Copied configuration from “${source.name}” (${iniPreview.changedCount} INI changes)`,
      );

      return {
        sourceId,
        targetId,
        sourceName: source.name,
        targetName: target.name,
        fingerprint: freshFingerprint,
        iniPreview,
        profileDiff: this.buildProfileDiff(source, target, selection, ctx),
        backupId,
        snapshotDir,
      };
    });
  }

  private composePayload(
    source: ServerProfile,
    target: ServerProfile,
    sourceIni: ServerIniPayload,
    targetIni: ServerIniPayload,
    selection: ConfigTransferSelection,
  ): { ini: ServerIniPayload } {
    const passwordsFromSource = selection.passwords
      ? {
          ...profileToIniIdentity(target),
          adminPassword: source.adminPassword,
          serverPassword: source.serverPassword,
        }
      : undefined;

    return {
      ini: composeIniPayloadFromSelection(sourceIni, targetIni, selection, profileToIniIdentity(target), {
        passwordsFromSource,
      }),
    };
  }

  private async loadTransferContext(sourceId: string, targetId: string) {
    const sourceIni = await this.ini.readServerIni(sourceId);
    const targetIni = await this.ini.readServerIni(targetId);
    return {
      sourceIni,
      targetIni,
      sourcePolicy: this.backups.getPolicy(sourceId),
      targetPolicy: this.backups.getPolicy(targetId),
      sourceCrash: this.readCrashPolicy(sourceId),
      targetCrash: this.readCrashPolicy(targetId),
      sourceMaintenance: this.readMaintenancePolicy(sourceId),
      targetMaintenance: this.readMaintenancePolicy(targetId),
    };
  }

  private buildFingerprint(
    source: ServerProfile,
    target: ServerProfile,
    selection: ConfigTransferSelection,
    ctx: Awaited<ReturnType<ConfigTransferService["loadTransferContext"]>>,
  ): string {
    return hashParts([
      source.id,
      target.id,
      profileTransferFingerprint(source),
      profileTransferFingerprint(target),
      ctx.sourceIni.payload.gameUserSettings,
      ctx.sourceIni.payload.game,
      ctx.targetIni.payload.gameUserSettings,
      ctx.targetIni.payload.game,
      policyFingerprint(ctx.sourcePolicy),
      policyFingerprint(ctx.targetPolicy),
      crashRecoveryFingerprint(ctx.sourceCrash),
      crashRecoveryFingerprint(ctx.targetCrash),
      maintenanceFingerprint(ctx.sourceMaintenance),
      maintenanceFingerprint(ctx.targetMaintenance),
      JSON.stringify(selection),
    ]);
  }

  private buildProfileDiff(
    source: ServerProfile,
    target: ServerProfile,
    selection: ConfigTransferSelection,
    ctx: Awaited<ReturnType<ConfigTransferService["loadTransferContext"]>>,
  ) {
    return buildConfigTransferProfileDiff(
      source,
      target,
      selection,
      ctx.sourcePolicy,
      ctx.targetPolicy,
      ctx.sourceCrash,
      ctx.targetCrash,
      ctx.sourceMaintenance,
      ctx.targetMaintenance,
    );
  }

  private async buildWarnings(
    source: ServerProfile,
    target: ServerProfile,
    selection: ConfigTransferSelection,
  ): Promise<string[]> {
    const warnings: string[] = [];
    if (this.runtime.getStatus(source.id).status !== "stopped") {
      warnings.push("Source is running — we copy saved settings, not live game memory.");
    }
    if (selection.passwords) {
      warnings.push("Passwords will be copied (hidden in this preview).");
    }
    if (composedLaunchEnablesExclusiveJoin(source, target, selection)) {
      warnings.push(CONFIG_TRANSFER_EXCLUSIVE_JOIN_WARNING);
    }
    if (selection.asaApi && source.useAsaApi === true && !asaApiStartFilesReady(target.installDir, source)) {
      const modeLabel = source.useAsaApiLoader === true ? "AsaApiLoader" : "Version.dll";
      warnings.push(
        `Source uses Ark Server API (${modeLabel}), but this target is missing the files that mode needs. Start will fail until you install Ark Server API on that profile.`,
      );
    }
    return warnings;
  }

  private async createPreCopySnapshot(
    serverId: string,
    current: Awaited<ReturnType<IniService["readServerIni"]>>,
    ctx: Awaited<ReturnType<ConfigTransferService["loadTransferContext"]>>,
  ): Promise<{ backupId: string | null; snapshotDir: string }> {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const snapshotDir = join(dirname(current.gameUserSettingsPath), ".yark-pre-copy", stamp);
    await mkdir(snapshotDir, { recursive: true });
    await this.copyOrWrite(
      current.gameUserSettingsPath,
      join(snapshotDir, "GameUserSettings.ini"),
      current.payload.gameUserSettings,
    );
    await this.copyOrWrite(current.gameIniPath, join(snapshotDir, "Game.ini"), current.payload.game);

    const target = this.requireServer(serverId);
    await writeFile(
      join(snapshotDir, "profile-policy.json"),
      JSON.stringify(
        {
          profile: target,
          policy: ctx.targetPolicy,
          crashRecovery: ctx.targetCrash,
          maintenance: ctx.targetMaintenance,
        },
        null,
        2,
      ),
      "utf8",
    );

    let backupId: string | null = null;
    try {
      const records = await this.backups.createManualBackup(serverId, ["ini"]);
      backupId = records.find((row) => row.kind === "ini")?.id ?? null;
    } catch {
      // Local snapshot is enough when catalog backup is unavailable.
    }

    return { backupId, snapshotDir };
  }

  private async copyOrWrite(sourcePath: string, destPath: string, fallbackText: string): Promise<void> {
    try {
      await copyFile(sourcePath, destPath);
    } catch {
      await writeFile(destPath, fallbackText, "utf8");
    }
  }

  private async writeIniPayload(
    current: Awaited<ReturnType<IniService["readServerIni"]>>,
    payload: ServerIniPayload,
    selection: ConfigTransferSelection,
  ): Promise<void> {
    await mkdir(dirname(current.gameUserSettingsPath), { recursive: true });
    const hadPending = this.ini.hasPendingServerIni(current.serverId);
    const writeGus = hadPending || selection.gameUserSettings.enabled;
    const writeGame = hadPending || selection.game.enabled;
    // When a pending draft exists, `payload` already carries the merged
    // non-selected file from that draft — both files must hit disk before we
    // drop the queue or Game.ini / GUS edits are lost (#530).
    if (writeGus) {
      await writeFile(current.gameUserSettingsPath, payload.gameUserSettings, "utf8");
    }
    if (writeGame) {
      await writeFile(current.gameIniPath, payload.game, "utf8");
    }
    this.ini.clearPendingServerIni(current.serverId);
  }

  private async rollbackTarget(
    targetId: string,
    profileSnapshot: ServerProfile,
    policySnapshot: BackupPolicy,
    crashSnapshot: CrashRecoveryPolicy,
    maintenanceSnapshotRow: MaintenancePolicy,
    targetIni: Awaited<ReturnType<IniService["readServerIni"]>>,
    snapshotDir: string,
    selection: ConfigTransferSelection,
  ): Promise<void> {
    try {
      if (profileNeedsTransferWrite(selection)) {
        this.instances.update(targetId, profileInputFromSnapshot(profileSnapshot));
      }
      if (selection.backupPolicy) {
        this.backups.setPolicy(targetId, backupPolicyWriteFromSnapshot(policySnapshot));
      }
      if (selection.crashRecovery) {
        this.crashRecoveryRepo.restorePolicy(crashSnapshot);
      }
      if (selection.maintenanceSchedule) {
        this.maintenanceRepo.setPolicy(maintenanceWriteFromSnapshot(targetId, maintenanceSnapshotRow));
      }
      if (selection.gameUserSettings.enabled || selection.game.enabled) {
        const gus = await readFile(join(snapshotDir, "GameUserSettings.ini"), "utf8").catch(
          () => targetIni.payload.gameUserSettings,
        );
        const game = await readFile(join(snapshotDir, "Game.ini"), "utf8").catch(() => targetIni.payload.game);
        await this.writeIniPayload(
          targetIni,
          {
            gameUserSettings: gus,
            game,
          },
          selection,
        );
      }
    } catch (rollbackError) {
      throw new Error(
        `Configuration copy failed and rollback also failed (snapshot ${snapshotDir}): ${
          rollbackError instanceof Error ? rollbackError.message : String(rollbackError)
        }`,
      );
    }
  }

  private readCrashPolicy(serverId: string): CrashRecoveryPolicy {
    this.crashRecoveryRepo.ensurePolicy(serverId);
    return this.crashRecoveryRepo.getPolicy(serverId);
  }

  private readMaintenancePolicy(serverId: string): MaintenancePolicy {
    this.maintenanceRepo.ensurePolicy(serverId);
    return this.maintenanceRepo.getPolicy(serverId);
  }

  private requireServer(serverId: string): ServerProfile {
    const server = this.servers.get(serverId);
    if (server === null) {
      throw new Error("Server does not exist");
    }
    return server;
  }
}
