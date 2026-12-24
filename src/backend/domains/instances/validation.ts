import { z } from "zod";
import { MAP_NAME_COPY } from "@shared/asa/map-name-copy";
import { isOfficialMap, isValidMapSaveFolder, validateMapIdentity } from "@shared/asa/map-identity";
import {
  getServerFolderNameError,
  getWindowsPathError,
  MAX_WINDOWS_PATH_LENGTH,
} from "@shared/server/server-install-path";
import { findLaunchArgConflicts } from "@shared/asa/structured-launch-options";
import { PORT_MAX, PORT_MIN, type ServerProfileInput, type ValidationIssue } from "@shared/types";

export { findPortConflicts } from "@shared/server/port-conflicts";

/** Absolute Windows path (drive letter or UNC). */
const WINDOWS_ABS_PATH = /^(?:[a-zA-Z]:[\\/]|\\\\)/;

const portSchema = z
  .number()
  .int()
  .min(PORT_MIN, `Port must be >= ${PORT_MIN}`)
  .max(PORT_MAX, `Port must be <= ${PORT_MAX}`);

const windowsPathSchema = z
  .string()
  .min(3, "Path required")
  .max(MAX_WINDOWS_PATH_LENGTH, "Path too long")
  .regex(WINDOWS_ABS_PATH, "Must be an absolute Windows path");

const serverProfileInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name required")
    .max(64)
    .superRefine((value, ctx) => {
      const error = getServerFolderNameError(value);
      if (error !== null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: error });
      }
    }),
  map: z.string().trim().min(1, "Map required"),
  installDir: windowsPathSchema,
  sessionName: z.string().trim().min(1, "Session name required").max(96),
  maxPlayers: z.number().int().min(0, "Max players must be >= 0").max(255, "Max players must be <= 255"),
  gamePort: portSchema,
  queryPort: portSchema,
  rconPort: portSchema,
  serverPassword: z.string().nullable(),
  adminPassword: z.string().min(4, "Admin password must be at least 4 characters"),
  clusterId: z.string().trim().min(1).nullable(),
  clusterDir: windowsPathSchema.nullable(),
  extraArgs: z.array(z.string()),
  structuredLaunchArgs: z
    .record(
      z.string(),
      z.object({
        enabled: z.boolean(),
        value: z.string().optional(),
      }),
    )
    .optional(),
  mods: z.array(z.string().trim().min(1)),
});

/**
 * IPC errors pass through the credential sanitizer, which drops `adminPassword: …` lines as
 * leaked secrets. Password issues therefore carry only their message, never a `field:` prefix (#757).
 */
const PASSWORD_ISSUE_FIELDS = new Set(["adminPassword", "serverPassword"]);

export function formatProfileValidationIssues(issues: readonly ValidationIssue[]): string {
  return issues
    .map((issue) => (PASSWORD_ISSUE_FIELDS.has(issue.field) ? issue.message : `${issue.field}: ${issue.message}`))
    .join(" | ");
}

export interface ValidateProfileInputOptions {
  /**
   * New profiles (`servers:create`) accept official maps or a custom map only
   * when linked via Search Maps… (mapModId on mods and enabled).
   */
  create?: boolean;
}

/**
 * Validates a profile input. Returns a list of issues (empty if valid).
 */
export function validateProfileInput(
  input: ServerProfileInput,
  options?: ValidateProfileInputOptions,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const parsed = serverProfileInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const err of parsed.error.errors) {
      issues.push({ field: err.path.join(".") || "root", message: err.message });
    }
    return issues;
  }

  const { gamePort, queryPort, rconPort, clusterId, clusterDir, installDir } = parsed.data;

  if (options?.create === true) {
    const mapModId = input.mapModId?.trim() ?? "";
    const disabled = new Set(input.disabledMods ?? []);
    const needsLinkedMapMod = !isOfficialMap(parsed.data.map) || mapModId.length > 0;
    if (needsLinkedMapMod) {
      if (mapModId.length === 0) {
        issues.push({
          field: "map",
          message: MAP_NAME_COPY.createNeedsSearchMaps,
        });
      } else if (!parsed.data.mods.includes(mapModId)) {
        issues.push({
          field: "mapModId",
          message: "Map mod Project ID must be on the server mods list.",
        });
      } else if (disabled.has(mapModId)) {
        issues.push({
          field: "mapModId",
          message: "Map mod Project ID must be enabled on Mods.",
        });
      }
    }
  }

  const installDirError = getWindowsPathError(installDir, "Install directory");
  if (installDirError !== null) {
    issues.push({ field: "installDir", message: installDirError });
  }
  if (clusterDir !== null) {
    const clusterDirError = getWindowsPathError(clusterDir, "Cluster directory");
    if (clusterDirError !== null) {
      issues.push({ field: "clusterDir", message: clusterDirError });
    }
  }

  const ports = [gamePort, queryPort, rconPort];
  if (new Set(ports).size !== ports.length) {
    issues.push({
      field: "ports",
      message: "Game, query, and RCON ports must be distinct",
    });
  }
  if (clusterId !== null && clusterDir === null) {
    issues.push({
      field: "clusterDir",
      message: "A server with a cluster id requires a cluster directory",
    });
  }
  const uniqueMods = new Set(parsed.data.mods);
  if (uniqueMods.size !== parsed.data.mods.length) {
    issues.push({ field: "mods", message: "Duplicate mods in the list" });
  }
  for (const conflict of findLaunchArgConflicts({
    structured: parsed.data.structuredLaunchArgs,
    extraArgs: parsed.data.extraArgs,
  })) {
    issues.push({
      field: conflict.field ?? "extraArgs",
      message: conflict.message,
    });
  }

  for (const mapIssue of validateMapIdentity({
    map: parsed.data.map,
    mapModId: input.mapModId,
    mods: parsed.data.mods,
    disabledMods: input.disabledMods,
    passiveMods: input.passiveMods,
  })) {
    // Warnings (disabled/missing map mod) surface in Launch/start (#194).
    if (mapIssue.severity === "error") {
      issues.push({ field: mapIssue.field, message: mapIssue.message });
    }
  }

  if (!isValidMapSaveFolder(input.mapSaveFolder)) {
    issues.push({
      field: "mapSaveFolder",
      message: "World save folder must be a single folder name under SavedArks (no path separators)",
    });
  }

  return issues;
}
