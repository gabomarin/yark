import { describe, expect, it } from "vitest";
import {
  discordBotEnableBlockedReason,
  parseDiscordBotPreferences,
  parseDiscordRoleIds,
  redactDiscordBotSecret,
} from "@shared/settings/discord-bot";
import { everyoneCanViewDiscordChannel } from "@shared/settings/discord-channel-privacy";

describe("discord bot settings", () => {
  it("defaults off and parses stored role IDs", () => {
    expect(parseDiscordBotPreferences(null).enabled).toBe(false);
    expect(parseDiscordRoleIds(" 111, 222 111 ")).toEqual(["111", "222"]);
  });

  it("blocks enable until token, guild, private channel, and roles are present", () => {
    expect(
      discordBotEnableBlockedReason({
        enabled: true,
        token: "",
        guildId: "12345678901234567",
        channelId: "12345678901234568",
        roleIds: ["12345678901234569"],
      }),
    ).toMatch(/token/i);
    expect(
      discordBotEnableBlockedReason({
        enabled: true,
        token: "bot-token",
        guildId: "12345678901234567",
        channelId: "12345678901234568",
        roleIds: ["12345678901234567"],
      }),
    ).toMatch(/everyone/i);
  });

  it("redacts the bot token from error text", () => {
    expect(redactDiscordBotSecret("login failed for secret-token", "secret-token")).toBe("login failed for [redacted]");
  });

  it("allows enable when a token is already stored and the field is left blank", () => {
    expect(
      discordBotEnableBlockedReason(
        {
          enabled: true,
          token: "",
          guildId: "12345678901234567",
          channelId: "12345678901234568",
          roleIds: ["12345678901234569"],
        },
        { tokenConfigured: true },
      ),
    ).toBeNull();
  });
});

describe("discord channel privacy", () => {
  const guildId = "100000000000000001";

  it("treats a channel as public when @everyone can view it", () => {
    expect(
      everyoneCanViewDiscordChannel({
        guildId,
        roles: [{ id: guildId, permissions: String(1n << 10n) }],
        overwrites: [],
      }),
    ).toBe(true);
  });

  it("treats a channel as private when @everyone is denied View Channel", () => {
    expect(
      everyoneCanViewDiscordChannel({
        guildId,
        roles: [{ id: guildId, permissions: String(1n << 10n) }],
        overwrites: [{ id: guildId, type: 0, allow: "0", deny: String(1n << 10n) }],
      }),
    ).toBe(false);
  });
});
