export const DISCORD_BOT_SETTING_KEY = "discord.bot.v1";

export const DISCORD_BOT_TOKEN_MAX_LENGTH = 200;
export const DISCORD_SNOWFLAKE_MAX_LENGTH = 20;
export const DISCORD_BOT_MAX_ROLE_IDS = 20;

const SNOWFLAKE = /^\d{17,20}$/;

export type DiscordBotConnectionState = "offline" | "connecting" | "ready" | "error";

export interface DiscordBotPreferences {
  enabled: boolean;
  token: string;
  guildId: string;
  channelId: string;
  roleIds: string[];
}

export interface DiscordBotStatus {
  state: DiscordBotConnectionState;
  error: string | null;
  botTag: string | null;
}

export interface DiscordBotSnapshot {
  preferences: DiscordBotPreferences;
  /** True when a token is stored. The snapshot never includes the raw token. */
  tokenConfigured: boolean;
  status: DiscordBotStatus;
}

export const DEFAULT_DISCORD_BOT_PREFERENCES: DiscordBotPreferences = {
  enabled: false,
  token: "",
  guildId: "",
  channelId: "",
  roleIds: [],
};

export const DEFAULT_DISCORD_BOT_STATUS: DiscordBotStatus = {
  state: "offline",
  error: null,
  botTag: null,
};

function isDiscordSnowflake(value: string): boolean {
  return SNOWFLAKE.test(value.trim());
}

/** Parse comma/whitespace-separated role IDs, dropping blanks and duplicates. */
export function parseDiscordRoleIds(raw: string): string[] {
  const seen = new Set<string>();
  const roleIds: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const id = part.trim();
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    roleIds.push(id);
  }
  return roleIds;
}

export function formatDiscordRoleIds(roleIds: readonly string[]): string {
  return roleIds.join(", ");
}

export function parseDiscordBotPreferences(raw: string | null): DiscordBotPreferences {
  if (raw === null) return structuredClone(DEFAULT_DISCORD_BOT_PREFERENCES);
  try {
    const value = JSON.parse(raw) as Partial<DiscordBotPreferences>;
    const roleIds = Array.isArray(value.roleIds)
      ? value.roleIds.filter((id): id is string => typeof id === "string").map((id) => id.trim())
      : [];
    return {
      enabled: value.enabled === true,
      token: typeof value.token === "string" ? value.token.trim() : "",
      guildId: typeof value.guildId === "string" ? value.guildId.trim() : "",
      channelId: typeof value.channelId === "string" ? value.channelId.trim() : "",
      roleIds: [...new Set(roleIds.filter((id) => id.length > 0))].slice(0, DISCORD_BOT_MAX_ROLE_IDS),
    };
  } catch {
    return structuredClone(DEFAULT_DISCORD_BOT_PREFERENCES);
  }
}

export function serializeDiscordBotPreferences(preferences: DiscordBotPreferences): string {
  return JSON.stringify({
    enabled: preferences.enabled === true,
    token: preferences.token.trim(),
    guildId: preferences.guildId.trim(),
    channelId: preferences.channelId.trim(),
    roleIds: parseDiscordRoleIds(preferences.roleIds.join(",")),
  });
}

/** Operator-facing reason the bot cannot be enabled, or null when the draft is complete. */
export function discordBotEnableBlockedReason(
  preferences: DiscordBotPreferences,
  options: { tokenConfigured?: boolean } = {},
): string | null {
  if (preferences.token.trim().length === 0 && options.tokenConfigured !== true) {
    return "Enter the bot token from the Discord Developer Portal.";
  }
  if (!isDiscordSnowflake(preferences.guildId)) return "Enter the Discord server ID.";
  if (!isDiscordSnowflake(preferences.channelId)) return "Enter the private channel ID.";
  if (preferences.roleIds.length === 0) return "Add at least one allowed role ID.";
  if (preferences.roleIds.some((id) => !isDiscordSnowflake(id))) return "Each role ID must be a Discord snowflake.";
  if (preferences.roleIds.includes(preferences.guildId.trim())) {
    return "Do not use @everyone as an allowed role.";
  }
  if (preferences.roleIds.length > DISCORD_BOT_MAX_ROLE_IDS) {
    return `Use at most ${DISCORD_BOT_MAX_ROLE_IDS} role IDs.`;
  }
  return null;
}

export function redactDiscordBotSecret(text: string, token: string): string {
  const secret = token.trim();
  if (secret.length === 0) return text;
  return text.split(secret).join("[redacted]");
}
