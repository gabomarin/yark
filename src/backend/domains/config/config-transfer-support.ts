import { createHash } from "node:crypto";
import {
  composeModLists,
  composeStringList,
  composeStructuredLaunchArgs,
  launchTokensEnableExclusiveJoin,
  type ConfigTransferSelection,
} from "@shared/ini/config-transfer";
import { buildStructuredLaunchArgList } from "@shared/asa/structured-launch-options";
import type {
  BackupPolicy,
  ConfigTransferCrashRecoverySnapshot,
  ConfigTransferMaintenanceSnapshot,
  ConfigTransferProfileDiff,
  CrashRecoveryPolicy,
  MaintenancePolicy,
  ServerProfile,
  ServerProfileInput,
} from "@shared/types";

export function hashParts(parts: string[]): string {
  return createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 24);
}

export function policyFingerprint(policy: BackupPolicy): string {
  return JSON.stringify({
    enabled: policy.enabled,
    intervalMinutes: policy.intervalMinutes,
    retainCountWorld: policy.retainCountWorld,
    retainCountPlayers: policy.retainCountPlayers,
    retainCountIni: policy.retainCountIni,
    backupDir: policy.backupDir,
    protectNewManualWorld: policy.protectNewManualWorld,
    protectNewManualIni: policy.protectNewManualIni,
    updatedAt: policy.updatedAt,
  });
}

export function profileTransferFingerprint(profile: ServerProfile): string {
  // Do not include password plaintext — profile.updatedAt already changes on
  // password edits, and CodeQL treats password→sha256 as insecure storage.
  return JSON.stringify({
    updatedAt: profile.updatedAt,
    mods: profile.mods,
    disabledMods: profile.disabledMods ?? [],
    passiveMods: profile.passiveMods ?? [],
    extraArgs: profile.extraArgs,
    structuredLaunchArgs: profile.structuredLaunchArgs ?? {},
    modMetadataCache: profile.modMetadataCache ?? {},
    maxPlayers: profile.maxPlayers,
    useAsaApi: profile.useAsaApi === true,
    useAsaApiLoader: profile.useAsaApiLoader === true,
  });
}

export function crashRecoveryFingerprint(policy: CrashRecoveryPolicy): string {
  return JSON.stringify({
    enabled: policy.enabled,
    maxAttempts: policy.maxAttempts,
    backoffSeconds: policy.backoffSeconds,
    stabilitySeconds: policy.stabilitySeconds,
    attempts: policy.attempts,
    paused: policy.paused,
    lastFailureReason: policy.lastFailureReason,
    updatedAt: policy.updatedAt,
  });
}

export function maintenanceFingerprint(policy: MaintenancePolicy): string {
  return JSON.stringify({
    restartEnabled: policy.restartEnabled,
    wipeEnabled: policy.wipeEnabled,
    updateEnabled: policy.updateEnabled,
    manualRestartWarningsEnabled: policy.manualRestartWarningsEnabled,
    restartDaysOfWeek: policy.restartDaysOfWeek,
    restartTimeLocal: policy.restartTimeLocal,
    wipeSaveWorldFirst: policy.wipeSaveWorldFirst,
    restartWarnings: policy.restartWarnings,
    updateWarnings: policy.updateWarnings,
    manualRestartWarnings: policy.manualRestartWarnings,
    updatedAt: policy.updatedAt,
  });
}

export function crashRecoverySnapshot(policy: CrashRecoveryPolicy): ConfigTransferCrashRecoverySnapshot {
  return {
    enabled: policy.enabled,
    maxAttempts: policy.maxAttempts,
    backoffSeconds: policy.backoffSeconds,
    stabilitySeconds: policy.stabilitySeconds,
  };
}

export function maintenanceSnapshot(policy: MaintenancePolicy): ConfigTransferMaintenanceSnapshot {
  return {
    restartEnabled: policy.restartEnabled,
    wipeEnabled: policy.wipeEnabled,
    updateEnabled: policy.updateEnabled,
    manualRestartWarningsEnabled: policy.manualRestartWarningsEnabled,
    restartDaysOfWeek: [...policy.restartDaysOfWeek],
    restartTimeLocal: policy.restartTimeLocal,
    wipeSaveWorldFirst: policy.wipeSaveWorldFirst,
    restartWarnings: {
      ...policy.restartWarnings,
      customOffsets: [...policy.restartWarnings.customOffsets],
    },
    updateWarnings: {
      ...policy.updateWarnings,
      customOffsets: [...policy.updateWarnings.customOffsets],
    },
    manualRestartWarnings: {
      ...policy.manualRestartWarnings,
      customOffsets: [...policy.manualRestartWarnings.customOffsets],
    },
  };
}

export function profileNeedsTransferWrite(selection: ConfigTransferSelection): boolean {
  return (
    selection.mods.enabled ||
    selection.extraArgs.enabled ||
    selection.passwords ||
    selection.maxPlayers ||
    selection.asaApi
  );
}

export function buildTransferredProfileInput(
  source: ServerProfile,
  target: ServerProfile,
  selection: ConfigTransferSelection,
): ServerProfileInput {
  const composedMods = selection.mods.enabled
    ? composeModLists(
        {
          mods: source.mods,
          disabledMods: source.disabledMods ?? [],
          passiveMods: source.passiveMods ?? [],
          modMetadataCache: source.modMetadataCache ?? {},
        },
        {
          mods: target.mods,
          disabledMods: target.disabledMods ?? [],
          passiveMods: target.passiveMods ?? [],
          modMetadataCache: target.modMetadataCache ?? {},
        },
        selection.mods.strategy,
      )
    : null;
  return {
    name: target.name,
    map: target.map,
    mapModId: target.mapModId ?? null,
    mapSaveFolder: target.mapSaveFolder ?? null,
    installDir: target.installDir,
    autoStart: target.autoStart,
    useAsaApi: selection.asaApi ? source.useAsaApi === true : target.useAsaApi === true,
    useAsaApiLoader: selection.asaApi ? source.useAsaApiLoader === true : target.useAsaApiLoader === true,
    sessionName: target.sessionName,
    maxPlayers: selection.maxPlayers ? source.maxPlayers : target.maxPlayers,
    gamePort: target.gamePort,
    queryPort: target.queryPort,
    rconPort: target.rconPort,
    serverPassword: selection.passwords ? source.serverPassword : target.serverPassword,
    adminPassword: selection.passwords ? source.adminPassword : target.adminPassword,
    clusterId: target.clusterId,
    clusterDir: target.clusterDir,
    extraArgs: selection.extraArgs.enabled
      ? composeStringList(source.extraArgs, target.extraArgs, selection.extraArgs.strategy)
      : [...target.extraArgs],
    structuredLaunchArgs: selection.extraArgs.enabled
      ? composeStructuredLaunchArgs(
          source.structuredLaunchArgs,
          target.structuredLaunchArgs,
          selection.extraArgs.strategy,
        )
      : { ...(target.structuredLaunchArgs ?? {}) },
    mods: composedMods !== null ? composedMods.mods : [...target.mods],
    disabledMods: composedMods !== null ? composedMods.disabledMods : [...(target.disabledMods ?? [])],
    passiveMods: composedMods !== null ? composedMods.passiveMods : [...(target.passiveMods ?? [])],
    modMetadataCache: composedMods !== null ? composedMods.modMetadataCache : { ...(target.modMetadataCache ?? {}) },
  };
}

export function profileInputFromSnapshot(profile: ServerProfile): ServerProfileInput {
  return {
    name: profile.name,
    map: profile.map,
    mapModId: profile.mapModId ?? null,
    mapSaveFolder: profile.mapSaveFolder ?? null,
    installDir: profile.installDir,
    autoStart: profile.autoStart,
    useAsaApi: profile.useAsaApi === true,
    useAsaApiLoader: profile.useAsaApiLoader === true,
    sessionName: profile.sessionName,
    maxPlayers: profile.maxPlayers,
    gamePort: profile.gamePort,
    queryPort: profile.queryPort,
    rconPort: profile.rconPort,
    serverPassword: profile.serverPassword,
    adminPassword: profile.adminPassword,
    clusterId: profile.clusterId,
    clusterDir: profile.clusterDir,
    extraArgs: [...profile.extraArgs],
    structuredLaunchArgs: { ...(profile.structuredLaunchArgs ?? {}) },
    mods: [...profile.mods],
    disabledMods: [...(profile.disabledMods ?? [])],
    passiveMods: [...(profile.passiveMods ?? [])],
    modMetadataCache: { ...(profile.modMetadataCache ?? {}) },
  };
}

function backupPolicyDiffFields(policy: BackupPolicy): Omit<BackupPolicy, "serverId" | "updatedAt"> {
  return {
    enabled: policy.enabled,
    intervalMinutes: policy.intervalMinutes,
    retainCountWorld: policy.retainCountWorld,
    retainCountPlayers: policy.retainCountPlayers,
    retainCountIni: policy.retainCountIni,
    backupDir: policy.backupDir,
    protectNewManualWorld: policy.protectNewManualWorld,
    protectNewManualIni: policy.protectNewManualIni,
  };
}

export function buildConfigTransferProfileDiff(
  source: ServerProfile,
  target: ServerProfile,
  selection: ConfigTransferSelection,
  sourcePolicy: BackupPolicy,
  targetPolicy: BackupPolicy,
  sourceCrash: CrashRecoveryPolicy,
  targetCrash: CrashRecoveryPolicy,
  sourceMaintenance: MaintenancePolicy,
  targetMaintenance: MaintenancePolicy,
): ConfigTransferProfileDiff {
  const composedMods = selection.mods.enabled
    ? composeModLists(
        {
          mods: source.mods,
          disabledMods: source.disabledMods ?? [],
          passiveMods: source.passiveMods ?? [],
          modMetadataCache: source.modMetadataCache ?? {},
        },
        {
          mods: target.mods,
          disabledMods: target.disabledMods ?? [],
          passiveMods: target.passiveMods ?? [],
          modMetadataCache: target.modMetadataCache ?? {},
        },
        selection.mods.strategy,
      )
    : null;
  return {
    mods:
      composedMods !== null
        ? {
            before: [...target.mods],
            after: composedMods.mods,
            disabledBefore: [...(target.disabledMods ?? [])],
            disabledAfter: composedMods.disabledMods,
          }
        : null,
    extraArgs: selection.extraArgs.enabled
      ? {
          before: [...target.extraArgs],
          after: composeStringList(source.extraArgs, target.extraArgs, selection.extraArgs.strategy),
        }
      : null,
    structuredLaunchArgs: selection.extraArgs.enabled
      ? {
          before: buildStructuredLaunchArgList(target.structuredLaunchArgs),
          after: buildStructuredLaunchArgList(
            composeStructuredLaunchArgs(
              source.structuredLaunchArgs,
              target.structuredLaunchArgs,
              selection.extraArgs.strategy,
            ),
          ),
        }
      : null,
    backupPolicy: selection.backupPolicy
      ? {
          before: backupPolicyDiffFields(targetPolicy),
          after: {
            ...backupPolicyDiffFields(sourcePolicy),
            backupDir: targetPolicy.backupDir,
          },
        }
      : null,
    passwords: selection.passwords ? { changed: true, redacted: true } : null,
    maxPlayers: selection.maxPlayers ? { before: target.maxPlayers, after: source.maxPlayers } : null,
    asaApi: selection.asaApi
      ? {
          before: {
            useAsaApi: target.useAsaApi === true,
            useAsaApiLoader: target.useAsaApiLoader === true,
          },
          after: {
            useAsaApi: source.useAsaApi === true,
            useAsaApiLoader: source.useAsaApiLoader === true,
          },
        }
      : null,
    crashRecovery: selection.crashRecovery
      ? { before: crashRecoverySnapshot(targetCrash), after: crashRecoverySnapshot(sourceCrash) }
      : null,
    maintenanceSchedule: selection.maintenanceSchedule
      ? {
          before: maintenanceSnapshot(targetMaintenance),
          after: maintenanceSnapshot(sourceMaintenance),
        }
      : null,
  };
}

export function composedLaunchEnablesExclusiveJoin(
  source: ServerProfile,
  target: ServerProfile,
  selection: ConfigTransferSelection,
): boolean {
  if (!selection.extraArgs.enabled) return false;
  const extra = composeStringList(source.extraArgs, target.extraArgs, selection.extraArgs.strategy);
  const structured = composeStructuredLaunchArgs(
    source.structuredLaunchArgs,
    target.structuredLaunchArgs,
    selection.extraArgs.strategy,
  );
  return launchTokensEnableExclusiveJoin([...buildStructuredLaunchArgList(structured), ...extra]);
}

export function backupPolicyWriteFromSnapshot(policy: BackupPolicy): Omit<BackupPolicy, "serverId" | "updatedAt"> {
  return backupPolicyDiffFields(policy);
}

export function maintenanceWriteFromPolicy(
  policy: MaintenancePolicy,
): Omit<MaintenancePolicy, "serverId" | "updatedAt"> {
  const snapshot = maintenanceSnapshot(policy);
  return snapshot;
}

export function maintenanceWriteFromSnapshot(
  serverId: string,
  policy: MaintenancePolicy,
): Omit<MaintenancePolicy, "updatedAt"> {
  return {
    serverId,
    ...maintenanceSnapshot(policy),
  };
}
