import { ChannelType, Client, Events, GatewayIntentBits, Options, REST, Routes } from "discord.js";
import type { DiscordPermissionOverwrite, DiscordRolePermissions } from "../shared/settings/discord-channel-privacy";

interface DiscordBotGuildSnapshot {
  id: string;
}

interface DiscordBotChannelSnapshot {
  id: string;
  guildId: string | null;
  type: number;
  permissionOverwrites: DiscordPermissionOverwrite[];
}

interface DiscordBotTransportHandlers {
  onReady: (botTag: string) => void;
  onDisconnect: () => void;
  onReconnecting: () => void;
  onError: (error: Error) => void;
}

/** Gateway + REST surface used by DiscordBotService. Tests inject a fake. */
export interface DiscordBotTransport {
  login(token: string, handlers: DiscordBotTransportHandlers): Promise<void>;
  destroy(): Promise<void>;
  fetchCurrentUser(token: string): Promise<boolean>;
  fetchGuild(token: string, guildId: string): Promise<DiscordBotGuildSnapshot | null>;
  fetchChannel(token: string, channelId: string): Promise<DiscordBotChannelSnapshot | null>;
  fetchGuildRoles(token: string, guildId: string): Promise<DiscordRolePermissions[]>;
}

export const DISCORD_TEXT_CHANNEL_TYPES = new Set<number>([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function readOverwrites(value: unknown): DiscordPermissionOverwrite[] {
  if (!Array.isArray(value)) return [];
  const overwrites: DiscordPermissionOverwrite[] = [];
  for (const entry of value) {
    const row = asRecord(entry);
    if (row === null) continue;
    if (typeof row.id !== "string" || typeof row.type !== "number") continue;
    overwrites.push({
      id: row.id,
      type: row.type,
      allow: typeof row.allow === "string" ? row.allow : "0",
      deny: typeof row.deny === "string" ? row.deny : "0",
    });
  }
  return overwrites;
}

/** discord.js transport: Guilds intent only, no message cache, REST for allowlist checks. */
export function createDiscordJsTransport(): DiscordBotTransport {
  let client: Client | null = null;

  const restFor = (token: string): REST => new REST({ version: "10" }).setToken(token);

  return {
    async login(token, handlers) {
      await this.destroy();
      const next = new Client({
        intents: [GatewayIntentBits.Guilds],
        makeCache: Options.cacheWithLimits({
          ...Options.DefaultMakeCacheSettings,
          MessageManager: 0,
          GuildMemberManager: 0,
          PresenceManager: 0,
          ReactionManager: 0,
        }),
      });
      const markReady = (): void => {
        const tag = next.user?.tag;
        if (tag !== undefined) handlers.onReady(tag);
      };
      next.on(Events.ClientReady, (ready) => {
        handlers.onReady(ready.user.tag);
      });
      // ClientReady fires once; shard resume/ready restore the session after a drop.
      next.on(Events.ShardReady, markReady);
      next.on(Events.ShardResume, markReady);
      next.on(Events.ShardDisconnect, () => handlers.onDisconnect());
      next.on(Events.ShardReconnecting, () => handlers.onReconnecting());
      next.on(Events.Error, (error) => handlers.onError(error));
      // Slice 1 ignores interactions even if Discord delivers them.
      next.on(Events.InteractionCreate, () => undefined);
      client = next;
      await next.login(token);
    },

    async destroy() {
      if (client === null) return;
      client.removeAllListeners();
      client.destroy();
      client = null;
    },

    async fetchCurrentUser(token) {
      try {
        const data = asRecord(await restFor(token).get(Routes.user()));
        return data !== null && typeof data.id === "string";
      } catch {
        return false;
      }
    },

    async fetchGuild(token, guildId) {
      try {
        const data = asRecord(await restFor(token).get(Routes.guild(guildId)));
        return data !== null && typeof data.id === "string" ? { id: data.id } : null;
      } catch {
        return null;
      }
    },

    async fetchChannel(token, channelId) {
      try {
        const data = asRecord(await restFor(token).get(Routes.channel(channelId)));
        if (data === null || typeof data.id !== "string" || typeof data.type !== "number") return null;
        return {
          id: data.id,
          guildId: typeof data.guild_id === "string" ? data.guild_id : null,
          type: data.type,
          permissionOverwrites: readOverwrites(data.permission_overwrites),
        };
      } catch {
        return null;
      }
    },

    async fetchGuildRoles(token, guildId) {
      try {
        const data = await restFor(token).get(Routes.guildRoles(guildId));
        if (!Array.isArray(data)) return [];
        const roles: DiscordRolePermissions[] = [];
        for (const entry of data) {
          const row = asRecord(entry);
          if (row === null || typeof row.id !== "string") continue;
          roles.push({
            id: row.id,
            permissions: typeof row.permissions === "string" ? row.permissions : "0",
          });
        }
        return roles;
      } catch {
        return [];
      }
    },
  };
}
