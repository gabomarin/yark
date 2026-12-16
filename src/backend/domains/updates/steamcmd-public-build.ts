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

/**
 * Public branch `buildid` from `app_info_print` output.
 * Depot `"public"` manifests (gid/size) are ignored; only `branches` → `public` counts.
 */
export function parseSteamCmdPublicBuildId(output: string): string | null {
  const match = output.match(/"branches"\s*\{[\s\S]*?"public"\s*\{[^}]*?"buildid"\s+"(\d+)"/);
  return match?.[1] ?? null;
}

function formatSteamBuildLabel(buildId: string | null | undefined): string | null {
  if (buildId == null) return null;
  const trimmed = buildId.trim();
  return /^\d+$/.test(trimmed) ? `build ${trimmed}` : null;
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
  return formatSteamBuildLabel(parseSteamCmdPublicBuildId(output));
}
