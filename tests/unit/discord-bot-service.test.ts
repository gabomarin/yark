import { describe, expect, it, vi } from "vitest";
import { DiscordBotService } from "../../src/main/discord-bot-service";
import type { DiscordBotTransport } from "../../src/main/discord-bot-transport";
import type { AppSettingsRepository } from "../../src/backend/infra/db/app-settings-repository";
import { DISCORD_BOT_SETTING_KEY } from "@shared/settings/discord-bot";

const guildId = "100000000000000001";
const channelId = "100000000000000002";
const roleId = "100000000000000003";

function memorySettings(initial: Record<string, string> = {}): AppSettingsRepository {
  const store = { ...initial };
  return {
    get: (key: string) => store[key] ?? null,
    set: (key: string, value: string) => {
      store[key] = value;
    },
  } as unknown as AppSettingsRepository;
}

function transport(overrides: Partial<DiscordBotTransport> = {}): DiscordBotTransport {
  return {
    login: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
    fetchGuild: vi.fn().mockResolvedValue({ id: guildId }),
    fetchChannel: vi.fn().mockResolvedValue({
      id: channelId,
      guildId,
      type: 0,
      permissionOverwrites: [{ id: guildId, type: 0, allow: "0", deny: String(1n << 10n) }],
    }),
    fetchGuildRoles: vi.fn().mockResolvedValue([
      { id: guildId, permissions: String(1n << 10n) },
      { id: roleId, permissions: "0" },
    ]),
    ...overrides,
  };
}

const readyPrefs = {
  enabled: true,
  token: "super-secret-bot-token",
  guildId,
  channelId,
  roleIds: [roleId],
};

describe("DiscordBotService", () => {
  it("persists preferences independently and connects when enabled", async () => {
    const settings = memorySettings();
    const fake = transport();
    const service = new DiscordBotService(settings, fake);

    const snapshot = await service.setPreferences(readyPrefs);

    expect(snapshot.preferences.enabled).toBe(true);
    expect(settings.get(DISCORD_BOT_SETTING_KEY)).toContain("super-secret-bot-token");
    expect(fake.login).toHaveBeenCalledOnce();
    expect(service.getStatus().state).toBe("ready");
  });

  it("fails closed on a public channel and does not keep the bot enabled", async () => {
    const settings = memorySettings();
    const fake = transport({
      fetchChannel: vi.fn().mockResolvedValue({
        id: channelId,
        guildId,
        type: 0,
        permissionOverwrites: [],
      }),
    });
    const service = new DiscordBotService(settings, fake);

    await expect(service.setPreferences(readyPrefs)).rejects.toThrow(/private/i);
    expect(service.getPreferences().enabled).toBe(false);
    expect(fake.login).not.toHaveBeenCalled();
  });

  it("redacts the token when login fails", async () => {
    const settings = memorySettings();
    const fake = transport({
      login: vi.fn().mockRejectedValue(new Error("invalid token super-secret-bot-token")),
    });
    const service = new DiscordBotService(settings, fake);

    await expect(service.setPreferences(readyPrefs)).rejects.toThrow(/\[redacted\]/);
    expect(service.getPreferences().enabled).toBe(false);
    expect(service.getStatus().error).not.toContain("super-secret-bot-token");
  });

  it("disconnects when disabled", async () => {
    const settings = memorySettings();
    const fake = transport();
    const service = new DiscordBotService(settings, fake);
    await service.setPreferences(readyPrefs);
    await service.setPreferences({ ...readyPrefs, enabled: false });
    expect(fake.destroy).toHaveBeenCalled();
    expect(service.getStatus().state).toBe("offline");
  });

  it("fails closed when an allowed role is missing", async () => {
    const settings = memorySettings();
    const fake = transport({
      fetchGuildRoles: vi.fn().mockResolvedValue([{ id: guildId, permissions: String(1n << 10n) }]),
    });
    const service = new DiscordBotService(settings, fake);

    await expect(service.setPreferences(readyPrefs)).rejects.toThrow(/role/i);
    expect(service.getPreferences().enabled).toBe(false);
    expect(fake.login).not.toHaveBeenCalled();
  });

  it("fails closed when the bot cannot see the guild", async () => {
    const settings = memorySettings();
    const fake = transport({
      fetchGuild: vi.fn().mockResolvedValue(null),
    });
    const service = new DiscordBotService(settings, fake);

    await expect(service.setPreferences(readyPrefs)).rejects.toThrow(/token is invalid/i);
    expect(service.getPreferences().enabled).toBe(false);
    expect(fake.login).not.toHaveBeenCalled();
  });

  it("keeps YARK running when boot connect fails", async () => {
    const settings = memorySettings({
      [DISCORD_BOT_SETTING_KEY]: JSON.stringify(readyPrefs),
    });
    const fake = transport({
      login: vi.fn().mockRejectedValue(new Error("gateway down")),
    });
    const service = new DiscordBotService(settings, fake);

    await expect(service.startIfEnabled()).resolves.toBeUndefined();
    expect(service.getPreferences().enabled).toBe(true);
    expect(service.getStatus().state).toBe("error");
  });

  it("tests the allowlist over REST without opening a Gateway session", async () => {
    const settings = memorySettings();
    const fake = transport();
    const service = new DiscordBotService(settings, fake);

    await expect(service.testConnection(readyPrefs)).resolves.toMatchObject({ state: "ready" });
    expect(fake.login).not.toHaveBeenCalled();
  });
});
