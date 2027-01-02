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
import {
  createDiscordJsTransport,
  DISCORD_TEXT_CHANNEL_TYPES,
  type DiscordBotTransport,
} from "./discord-bot-transport";

export class DiscordBotService {
  private status: DiscordBotStatus = { ...DEFAULT_DISCORD_BOT_STATUS };
  private connectGeneration = 0;
  private mutationTail: Promise<void> = Promise.resolve();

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
    const preferences = this.getPreferences();
    return {
      preferences: { ...preferences, token: "" },
      tokenConfigured: preferences.token.length > 0,
      status: this.getStatus(),
    };
  }

  /** Connect on app start when the operator left the bot enabled. */
  async startIfEnabled(): Promise<void> {
    return this.enqueueMutation(async () => {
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
    });
  }

  async setPreferences(next: DiscordBotPreferences): Promise<DiscordBotSnapshot> {
    return this.enqueueMutation(() => this.setPreferencesLocked(next));
  }

  async testConnection(preferences: DiscordBotPreferences): Promise<DiscordBotStatus> {
    return this.enqueueMutation(async () => {
      const parsed = this.resolveIncomingPreferences(preferences);
      const blocked = discordBotEnableBlockedReason(parsed);
      if (blocked !== null) throw new Error(blocked);
      await this.verifyAllowlist(parsed);
      // REST allowlist success is not a Gateway session.
      return this.getStatus();
    });
  }

  async dispose(): Promise<void> {
    return this.enqueueMutation(() => this.disconnect("offline"));
  }

  private enqueueMutation<T>(work: () => Promise<T>): Promise<T> {
    const run = this.mutationTail.then(work, work);
    this.mutationTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private resolveIncomingPreferences(next: DiscordBotPreferences): DiscordBotPreferences {
    const parsed = parseDiscordBotPreferences(serializeDiscordBotPreferences(next));
    if (parsed.token.length > 0) return parsed;
    return { ...parsed, token: this.getPreferences().token };
  }

  private async setPreferencesLocked(next: DiscordBotPreferences): Promise<DiscordBotSnapshot> {
    const preferences = this.resolveIncomingPreferences(next);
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
    if (!(await this.transport.fetchCurrentUser(preferences.token))) {
      throw new Error("The bot token is invalid.");
    }
    const guild = await this.transport.fetchGuild(preferences.token, preferences.guildId);
    if (guild === null) {
      throw new Error("The bot is not in that Discord server, or the token is invalid.");
    }
    const channel = await this.transport.fetchChannel(preferences.token, preferences.channelId);
    if (channel === null || channel.guildId !== preferences.guildId) {
      throw new Error("That channel was not found in the configured Discord server.");
    }
    if (!DISCORD_TEXT_CHANNEL_TYPES.has(channel.type)) {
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
