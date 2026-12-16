import { ASA_APP_ID } from "@shared/asa/asa-steam";
import {
  execFileBounded,
  type ExecFileBoundedOptions,
  type ExecFileBoundedResult,
} from "../../infra/process/exec-file-bounded";
import { resolveSteamCmdHome, STEAMCMD_ENGLISH_ARGS, steamCmdSpawnEnv } from "./steamcmd-content-cache";

const PUBLIC_BUILD_QUERY_TIMEOUT_MS = 30_000;
const PUBLIC_BUILD_QUERY_MAX_BUFFER = 2 * 1024 * 1024;

type SteamCmdPublicBuildRunner = (
  file: string,
  args: readonly string[],
  options: ExecFileBoundedOptions,
) => Promise<ExecFileBoundedResult>;

/**
 * Read the public dedicated-server build from Steam itself.
 * No `force_install_dir` and no `app_update` — this must not download or write an install.
 */
export function buildSteamCmdPublicBuildQueryArgs(): string[] {
  return [
    ...STEAMCMD_ENGLISH_ARGS,
    "+login",
    "anonymous",
    "+app_info_update",
    "1",
    "+app_info_print",
    ASA_APP_ID,
    "+quit",
  ];
}

type VdfObject = { [key: string]: VdfValue };
type VdfValue = string | VdfObject;

type VdfToken = { kind: "string"; value: string } | { kind: "open" } | { kind: "close" };

/** Quoted strings and braces. Preamble lines outside the app tree are skipped. */
function tokenizeVdf(text: string): VdfToken[] {
  const tokens: VdfToken[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === " " || char === "\t" || char === "\r" || char === "\n") {
      index += 1;
      continue;
    }
    if (char === "/" && text[index + 1] === "/") {
      index += 2;
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    }
    if (char === "{") {
      tokens.push({ kind: "open" });
      index += 1;
      continue;
    }
    if (char === "}") {
      tokens.push({ kind: "close" });
      index += 1;
      continue;
    }
    if (char === '"') {
      index += 1;
      let value = "";
      while (index < text.length) {
        const current = text[index];
        if (current === "\\") {
          const escaped = text[index + 1];
          if (escaped === undefined) break;
          value += escaped;
          index += 2;
          continue;
        }
        if (current === '"') {
          index += 1;
          break;
        }
        value += current;
        index += 1;
      }
      tokens.push({ kind: "string", value });
      continue;
    }
    index += 1;
  }
  return tokens;
}

function parseVdfPairs(
  tokens: readonly VdfToken[],
  start: number,
  stopOnClose: boolean,
): { value: VdfObject; next: number } {
  const value: VdfObject = {};
  let index = start;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;
    if (token.kind === "close") {
      return { value, next: stopOnClose ? index + 1 : index };
    }
    if (token.kind !== "string") {
      index += 1;
      continue;
    }
    const next = tokens[index + 1];
    if (next === undefined) break;
    if (next.kind === "open") {
      const nested = parseVdfPairs(tokens, index + 2, true);
      value[token.value] = nested.value;
      index = nested.next;
      continue;
    }
    if (next.kind === "string") {
      value[token.value] = next.value;
      index += 2;
      continue;
    }
    index += 1;
  }
  return { value, next: index };
}

function readVdfString(node: VdfValue | undefined, path: readonly string[]): string | null {
  let current: VdfValue | undefined = node;
  for (const key of path) {
    if (typeof current !== "object") return null;
    current = current[key];
  }
  return typeof current === "string" ? current : null;
}

/**
 * Public branch buildid from `app_info_print`.
 * Only app `2430930` → `depots` → `branches` → `public` → `buildid`.
 * Depot manifest `"public"` blocks and `public_test_realm` are different keys.
 */
export function parseSteamCmdPublicBuildId(output: string): string | null {
  const root = parseVdfPairs(tokenizeVdf(output), 0, false).value;
  const buildId = readVdfString(root[ASA_APP_ID], ["depots", "branches", "public", "buildid"]);
  if (buildId === null) return null;
  const trimmed = buildId.trim();
  return /^\d+$/.test(trimmed) ? trimmed : null;
}

function outputFromExecFailure(error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const stdout = "stdout" in error && typeof error.stdout === "string" ? error.stdout : "";
  const stderr = "stderr" in error && typeof error.stderr === "string" ? error.stderr : "";
  return `${stdout}\n${stderr}`;
}

/** Ask SteamCMD for the public ASA dedicated build. Returns `build <id>` or null. */
export async function querySteamCmdPublicBuildId(
  steamcmdExe: string,
  run: SteamCmdPublicBuildRunner = execFileBounded,
): Promise<string | null> {
  const args = buildSteamCmdPublicBuildQueryArgs();
  let output = "";
  try {
    const result = await run(steamcmdExe, args, {
      timeoutMs: PUBLIC_BUILD_QUERY_TIMEOUT_MS,
      maxBuffer: PUBLIC_BUILD_QUERY_MAX_BUFFER,
      windowsHide: true,
      cwd: resolveSteamCmdHome(steamcmdExe),
      env: steamCmdSpawnEnv(),
    });
    output = `${result.stdout}\n${result.stderr}`;
  } catch (error) {
    output = outputFromExecFailure(error);
  }
  const buildId = parseSteamCmdPublicBuildId(output);
  return buildId === null ? null : `build ${buildId}`;
}
