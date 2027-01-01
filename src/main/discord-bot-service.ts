import type { AppSettingsRepository } from "../backend/infra/db/app-settings-repository";
import { everyoneCanViewDiscordChannel } from "../shared/settings/discord-channel-privacy";
import {
  DEFAULT_DISCORD_BOT_STATUS,
  DISCORD_BOT_SETTING_KEY,
  discordBotEnableBlockedReason,
  parseDiscordBotPreferences,
  redactDiscordBotSecret,
  serializeDiscordBotPreferences,
  type DiscordBotPreferences,
  type DiscordBotSnapshot,
  type DiscordBotStatus,
} from "../shared/settings/discord-bot";
import { createDiscordJsTransport, type DiscordBotTransport } from "./discord-bot-transport";

const TEXT_CHANNEL_TYPES = new Set([0, 5]);

export class DiscordBotService {
  private status: DiscordBotStatus = { ...DEFAULT_DISCORD_BOT_STATUS };
  private connectGeneration = 0;

  constructor(
    private readonly settings: AppSettingsRepository,
    private readonly transport: DiscordBotTransport = createDiscordJsTransport(),
  ) {}

  getPreferences(): DiscordBotPreferences {
    return parseDiscordBotPreferences(this.settings.get(DISCORD_BOT_SETTING_KEY));
  }

  getStatus(): DiscordBotStatus {
    return { ...this.status };
  }

  getSnapshot(): DiscordBotSnapshot {
    return { preferences: this.getPreferences(), status: this.getStatus() };
  }

  /** Connect on app start when the operator left the bot enabled. */
  async startIfEnabled(): Promise<void> {
    const preferences = this.getPreferences();
    if (!preferences.enabled) {
      await this.disconnect("offline");
      return;
    }
    try {
      await this.connect(preferences);
    } catch {
      // Keep YARK usable; Settings shows the connection error.
    }
  }

  async setPreferences(next: DiscordBotPreferences): Promise<DiscordBotSnapshot> {
    const preferences = parseDiscordBotPreferences(serializeDiscordBotPreferences(next));
    if (preferences.enabled) {
      const blocked = discordBotEnableBlockedReason(preferences);
      if (blocked !== null) {
        throw new Error(blocked);
      }
      await this.verifyAllowlist(preferences);
    }
    this.settings.set(DISCORD_BOT_SETTING_KEY, serializeDiscordBotPreferences(preferences));
    if (preferences.enabled) {
      try {
        await this.connect(preferences);
      } catch (error) {
        const disabled = { ...preferences, enabled: false };
        this.settings.set(DISCORD_BOT_SETTING_KEY, serializeDiscordBotPreferences(disabled));
        throw error;
      }
    } else {
      await this.disconnect("offline");
    }
    return this.getSnapshot();
  }

  async testConnection(preferences: DiscordBotPreferences): Promise<DiscordBotStatus> {
    const parsed = parseDiscordBotPreferences(serializeDiscordBotPreferences(preferences));
    const blocked = discordBotEnableBlockedReason(parsed);
    if (blocked !== null) throw new Error(blocked);
    await this.verifyAllowlist(parsed);
    return {
      state: "ready",
      error: null,
      botTag: this.status.botTag,
    };
  }

  async dispose(): Promise<void> {
    await this.disconnect("offline");
  }

  private async connect(preferences: DiscordBotPreferences): Promise<void> {
    const generation = ++this.connectGeneration;
    this.status = { state: "connecting", error: null, botTag: this.status.botTag };
    try {
      await this.verifyAllowlist(preferences);
      await this.transport.login(preferences.token, {
        onReady: (botTag) => {
          if (generation !== this.connectGeneration) return;
          this.status = { state: "ready", error: null, botTag };
        },
        onDisconnect: () => {
          if (generation !== this.connectGeneration) return;
          if (!this.getPreferences().enabled) return;
          this.status = {
            state: "connecting",
            error: "Discord disconnected. YARK will retry while the app is open.",
            botTag: this.status.botTag,
          };
        },
        onReconnecting: () => {
          if (generation !== this.connectGeneration) return;
          this.status = { state: "connecting", error: null, botTag: this.status.botTag };
        },
        onError: (error) => {
          if (generation !== this.connectGeneration) return;
          this.status = {
            state: "error",
            error: redactDiscordBotSecret(error.message, preferences.token),
            botTag: this.status.botTag,
          };
        },
      });
      if (generation !== this.connectGeneration) return;
      if (this.status.state === "connecting") {
        this.status = { state: "ready", error: null, botTag: this.status.botTag };
      }
    } catch (error) {
      if (generation !== this.connectGeneration) return;
      await this.transport.destroy();
      const message = redactDiscordBotSecret(
        error instanceof Error ? error.message : "Discord could not be reached",
        preferences.token,
      );
      this.status = { state: "error", error: message, botTag: null };
      throw new Error(message);
    }
  }

  private async disconnect(state: DiscordBotStatus["state"]): Promise<void> {
    this.connectGeneration += 1;
    await this.transport.destroy();
    this.status = { state, error: null, botTag: null };
  }

  private async verifyAllowlist(preferences: DiscordBotPreferences): Promise<void> {
    const guild = await this.transport.fetchGuild(preferences.token, preferences.guildId);
    if (guild === null) {
      throw new Error("The bot is not in that Discord server, or the token is invalid.");
    }
    const channel = await this.transport.fetchChannel(preferences.token, preferences.channelId);
    if (channel === null || channel.guildId !== preferences.guildId) {
      throw new Error("That channel was not found in the configured Discord server.");
    }
    if (!TEXT_CHANNEL_TYPES.has(channel.type)) {
      throw new Error("Choose a text or announcement channel.");
    }
    const roles = await this.transport.fetchGuildRoles(preferences.token, preferences.guildId);
    if (roles.length === 0) {
      throw new Error("YARK could not read roles for that Discord server.");
    }
    if (
      everyoneCanViewDiscordChannel({
        guildId: preferences.guildId,
        roles,
        overwrites: channel.permissionOverwrites,
      })
    ) {
      throw new Error("The command channel must be private. @everyone cannot be able to view it.");
    }
    const knownRoleIds = new Set(roles.map((role) => role.id));
    if (preferences.roleIds.some((id) => !knownRoleIds.has(id))) {
      throw new Error("One or more allowed role IDs were not found in that Discord server.");
    }
  }
}
