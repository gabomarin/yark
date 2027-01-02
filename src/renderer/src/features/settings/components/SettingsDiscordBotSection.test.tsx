import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { SettingsDiscordBotSection } from "./SettingsDiscordBotSection";

const snapshot = {
  preferences: { enabled: false, token: "", guildId: "", channelId: "", roleIds: [] as string[] },
  tokenConfigured: false,
  status: { state: "offline" as const, error: null, botTag: null },
};

afterEach(() => vi.unstubAllGlobals());

describe("SettingsDiscordBotSection", () => {
  it("keeps the bot off until required fields are present", async () => {
    const api = {
      getDiscordBot: vi.fn().mockResolvedValue({ ok: true, data: snapshot }),
      setDiscordBot: vi.fn(),
      testDiscordBot: vi.fn(),
    };
    vi.stubGlobal("api", api);
    const user = userEvent.setup();
    render(
      <MantineProvider>
        <SettingsDiscordBotSection />
      </MantineProvider>,
    );

    await user.click(await screen.findByRole("switch", { name: "Discord server controls" }));
    expect(api.setDiscordBot).not.toHaveBeenCalled();
    expect(screen.getByText("Enter the bot token from the Discord Developer Portal.")).toBeInTheDocument();
  });

  it("saves guild settings on blur", async () => {
    const api = {
      getDiscordBot: vi.fn().mockResolvedValue({ ok: true, data: snapshot }),
      setDiscordBot: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          preferences: { ...snapshot.preferences, guildId: "100000000000000001" },
          tokenConfigured: false,
          status: snapshot.status,
        },
      }),
      testDiscordBot: vi.fn(),
    };
    vi.stubGlobal("api", api);
    const user = userEvent.setup();
    render(
      <MantineProvider>
        <SettingsDiscordBotSection />
      </MantineProvider>,
    );

    const guild = await screen.findByLabelText("Server ID");
    await user.click(guild);
    await user.paste("100000000000000001");
    await user.tab();
    await waitFor(() => expect(api.setDiscordBot).toHaveBeenCalled());
  });
});
