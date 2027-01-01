/**
 * Selection model + helpers for one-shot config copy (#95).
 * Shared between renderer validation and backend composition.
 */

import type { StructuredLaunchArgs } from "../asa/structured-launch-options";
import { isYarkOwnedIniKey } from "../asa/yark-owned-ini-keys";

/** Preview warning when copied launch options enable exclusive join (#640). */
export const CONFIG_TRANSFER_EXCLUSIVE_JOIN_WARNING =
  "Launch options enable exclusive join. PlayersExclusiveJoinList.txt is not copied; an empty list blocks joins.";

export type ConfigTransferIniStrategy = "merge" | "replace";

interface ConfigTransferIniKeyRef {
  section: string;
  key: string;
}

export interface ConfigTransferIniFileSelection {
  enabled: boolean;
  strategy: ConfigTransferIniStrategy;
  /** When true, copy every key in the file (owned GUS keys still excluded). */
  entireFile: boolean;
  /** Include all keys from these sections. */
  sections: string[];
  /**
   * Individual keys. Always applied as merge for those keys
   * (even when strategy is replace).
   */
  keys: ConfigTransferIniKeyRef[];
}

/** Mods / launch-args selection with Merge vs Replace. */
interface ConfigTransferListSelection {
  enabled: boolean;
  strategy: ConfigTransferIniStrategy;
}

export interface ConfigTransferSelection {
  gameUserSettings: ConfigTransferIniFileSelection;
  game: ConfigTransferIniFileSelection;
  mods: ConfigTransferListSelection;
  extraArgs: ConfigTransferListSelection;
  backupPolicy: boolean;
  /** Opt-in; copies admin/server passwords from source onto target profile. */
  passwords: boolean;
  /** Opt-in; copies crash-recovery knobs only (#640). */
  crashRecovery: boolean;
  /** Opt-in; copies maintenance schedule/warnings (#640). */
  maintenanceSchedule: boolean;
  /** Opt-in; copies AsaApi Load-on-Start flags only (#640). */
  asaApi: boolean;
  /** Opt-in; copies profile maxPlayers / -WinLiveMaxPlayers (#640). */
  maxPlayers: boolean;
}

export function emptyIniFileSelection(strategy: ConfigTransferIniStrategy = "merge"): ConfigTransferIniFileSelection {
  return {
    enabled: false,
    strategy,
    entireFile: false,
    sections: [],
    keys: [],
  };
}

function emptyListSelection(strategy: ConfigTransferIniStrategy = "merge"): ConfigTransferListSelection {
  return { enabled: false, strategy };
}

export function emptyConfigTransferSelection(): ConfigTransferSelection {
  return {
    gameUserSettings: emptyIniFileSelection(),
    game: emptyIniFileSelection(),
    mods: emptyListSelection(),
    extraArgs: emptyListSelection(),
    backupPolicy: false,
    passwords: false,
    crashRecovery: false,
    maintenanceSchedule: false,
    asaApi: false,
    maxPlayers: false,
  };
}

export function configTransferSelectionHasWork(selection: ConfigTransferSelection): boolean {
  return (
    iniFileSelectionHasWork(selection.gameUserSettings) ||
    iniFileSelectionHasWork(selection.game) ||
    selection.mods.enabled ||
    selection.extraArgs.enabled ||
    selection.backupPolicy ||
    selection.passwords ||
    selection.crashRecovery ||
    selection.maintenanceSchedule ||
    selection.asaApi ||
    selection.maxPlayers
  );
}

function iniFileSelectionHasWork(file: ConfigTransferIniFileSelection): boolean {
  if (!file.enabled) return false;
  return file.entireFile || file.sections.length > 0 || file.keys.length > 0;
}

/** True when this GUS key must never be selected via the INI category. */
export function isConfigTransferBlockedGusKey(section: string, key: string): boolean {
  return isYarkOwnedIniKey(section, key);
}

/** Merge: keep target order, append missing source entries. Replace: source only. */
export function composeStringList(
  source: readonly string[],
  target: readonly string[],
  strategy: ConfigTransferIniStrategy,
): string[] {
  if (strategy === "replace") return [...source];
  const seen = new Set(target.map((item) => item.toLowerCase()));
  const next = [...target];
  for (const item of source) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(item);
  }
  return next;
}

/** Overlay structured Launch selections by catalog id, or replace with the source map. */
export function composeStructuredLaunchArgs(
  source: StructuredLaunchArgs | null | undefined,
  target: StructuredLaunchArgs | null | undefined,
  strategy: ConfigTransferIniStrategy,
): StructuredLaunchArgs {
  if (strategy === "replace") return { ...(source ?? {}) };
  return { ...(target ?? {}), ...(source ?? {}) };
}

function launchTokenStem(token: string): string {
  let t = token.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    t = t.slice(1, -1).trim();
  }
  t = (t.split(/[=\s]/)[0] ?? "").trim();
  return t.replace(/^[?-]+/, "").toLowerCase();
}

/** True when composed Extra arguments or structured tokens include exclusive join. */
export function launchTokensEnableExclusiveJoin(tokens: readonly string[]): boolean {
  return tokens.some((token) => launchTokenStem(token) === "exclusivejoin");
}

export function composeModLists<TCache>(
  source: {
    mods: readonly string[];
    disabledMods: readonly string[];
    passiveMods?: readonly string[];
    modMetadataCache: Record<string, TCache>;
  },
  target: {
    mods: readonly string[];
    disabledMods: readonly string[];
    passiveMods?: readonly string[];
    modMetadataCache: Record<string, TCache>;
  },
  strategy: ConfigTransferIniStrategy,
): {
  mods: string[];
  disabledMods: string[];
  passiveMods: string[];
  modMetadataCache: Record<string, TCache>;
} {
  if (strategy === "replace") {
    return {
      mods: [...source.mods],
      disabledMods: [...source.disabledMods],
      passiveMods: [...(source.passiveMods ?? [])],
      modMetadataCache: { ...source.modMetadataCache },
    };
  }

  const mods = composeStringList(source.mods, target.mods, "merge");
  const modSet = new Set(mods.map((id) => id.toLowerCase()));
  const disabled = new Set<string>();
  for (const id of target.disabledMods) {
    if (modSet.has(id.toLowerCase())) disabled.add(id);
  }
  for (const id of source.disabledMods) {
    if (modSet.has(id.toLowerCase())) disabled.add(id);
  }
  const disabledKeys = new Set([...disabled].map((id) => id.toLowerCase()));
  const passive = new Set<string>();
  for (const id of [...(target.passiveMods ?? []), ...(source.passiveMods ?? [])]) {
    const key = id.toLowerCase();
    if (modSet.has(key) && !disabledKeys.has(key)) passive.add(id);
  }
  return {
    mods,
    disabledMods: [...disabled],
    passiveMods: [...passive],
    modMetadataCache: {
      ...target.modMetadataCache,
      ...source.modMetadataCache,
    },
  };
}

export function assertConfigTransferSelection(selection: unknown): ConfigTransferSelection {
  if (selection === null || typeof selection !== "object") {
    throw new Error("Config transfer selection must be an object");
  }
  const raw = selection as Record<string, unknown>;
  return {
    gameUserSettings: assertIniFileSelection(raw.gameUserSettings, "gameUserSettings"),
    game: assertIniFileSelection(raw.game, "game"),
    mods: assertListSelection(raw.mods, "mods"),
    extraArgs: assertListSelection(raw.extraArgs, "extraArgs"),
    backupPolicy: Boolean(raw.backupPolicy),
    passwords: Boolean(raw.passwords),
    crashRecovery: Boolean(raw.crashRecovery),
    maintenanceSchedule: Boolean(raw.maintenanceSchedule),
    asaApi: Boolean(raw.asaApi),
    maxPlayers: Boolean(raw.maxPlayers),
  };
}

function assertListSelection(value: unknown, label: string): ConfigTransferListSelection {
  // Legacy boolean payloads (pre–merge/replace for lists).
  if (typeof value === "boolean") {
    return { enabled: value, strategy: "replace" };
  }
  if (value === null || typeof value !== "object") {
    throw new Error(`Config transfer ${label} selection must be an object`);
  }
  const raw = value as Record<string, unknown>;
  return {
    enabled: Boolean(raw.enabled),
    strategy: raw.strategy === "replace" ? "replace" : "merge",
  };
}

function assertIniFileSelection(value: unknown, label: string): ConfigTransferIniFileSelection {
  if (value === null || typeof value !== "object") {
    throw new Error(`Config transfer ${label} selection must be an object`);
  }
  const raw = value as Record<string, unknown>;
  const strategy = raw.strategy === "replace" ? "replace" : "merge";
  const sections = Array.isArray(raw.sections)
    ? raw.sections.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const keys: ConfigTransferIniKeyRef[] = [];
  if (Array.isArray(raw.keys)) {
    for (const entry of raw.keys) {
      if (entry === null || typeof entry !== "object") continue;
      const row = entry as Record<string, unknown>;
      if (typeof row.section !== "string" || typeof row.key !== "string") continue;
      const section = row.section.trim();
      const key = row.key.trim();
      if (section.length === 0 || key.length === 0) continue;
      if (label === "gameUserSettings" && isConfigTransferBlockedGusKey(section, key)) {
        continue;
      }
      keys.push({ section, key });
    }
  }
  return {
    enabled: Boolean(raw.enabled),
    strategy,
    entireFile: Boolean(raw.entireFile),
    sections,
    keys,
  };
}
