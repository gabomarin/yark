/**
 * Dev-only runtime-log labels for every RCON `SaveWorld` YARK initiates (#753).
 *
 * `ShooterGame.log` prints `Saving world...` without distinguishing the game's
 * own `AutoSavePeriodMinutes` timer from an external RCON flush. Unpackaged
 * builds write a matching `[dev] SaveWorld sent (origin: ...)` line to the
 * server's Runtime log so operators/devs can pair or rule out YARK saves.
 */

export type GracefulStopSaveOrigin = "stop" | "restart";

export type SaveWorldOrigin =
  | GracefulStopSaveOrigin
  | "scheduled world backup"
  | "manual backup"
  | "player-connect backup"
  | "player-disconnect backup"
  | "maintenance wild-dino wipe"
  | "manual RCON";

interface DevSaveWorldLogSink {
  logDevSaveWorldOrigin?: (serverId: string, origin: SaveWorldOrigin, detail?: string) => void;
}

export function formatDevSaveWorldLog(origin: SaveWorldOrigin, detail?: string): string {
  const trimmedDetail = detail?.trim();
  const suffix = trimmedDetail !== undefined && trimmedDetail.length > 0 ? `, ${trimmedDetail}` : "";
  return `[dev] SaveWorld sent (origin: ${origin}${suffix})`;
}

/** Matches `SaveWorld`, `cheat SaveWorld`, and `admincheat SaveWorld` (case-insensitive). */
export function isSaveWorldRconCommand(command: string): boolean {
  return /^(?:(?:admin)?cheat\s+)?saveworld$/i.test(command.trim());
}

export function logDevSaveWorldOrigin(
  sink: DevSaveWorldLogSink,
  serverId: string,
  origin: SaveWorldOrigin,
  detail?: string,
): void {
  sink.logDevSaveWorldOrigin?.(serverId, origin, detail);
}
