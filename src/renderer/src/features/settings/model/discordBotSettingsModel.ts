import type { DiscordBotConnectionState, DiscordBotStatus } from "@shared/settings/discord-bot";
import type { StatusWordTone } from "@ui/StatusWord/StatusWord";

export function discordBotStatusLabel(status: DiscordBotStatus, enabled: boolean): string {
  if (!enabled && status.state === "offline") return "Off";
  if (status.state === "connecting") return "Connecting";
  if (status.state === "ready") return status.botTag !== null ? `Ready · ${status.botTag}` : "Ready";
  if (status.state === "error") return "Error";
  return "Off";
}

export function discordBotStatusTone(state: DiscordBotConnectionState, enabled: boolean): StatusWordTone {
  if (state === "ready") return "ok";
  if (state === "connecting") return "info";
  if (state === "error") return "danger";
  return enabled ? "warn" : "neutral";
}
