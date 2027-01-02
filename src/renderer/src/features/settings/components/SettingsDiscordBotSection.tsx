import { useEffect, useRef, useState, type ReactElement } from "react";
import { Button, Group, PasswordInput, Stack, Switch, Text, TextInput } from "@mantine/core";
import { AppAlert } from "@ui/AppAlert/AppAlert";
import { AppSurfaceCard } from "@ui/AppSurfaceCard/AppSurfaceCard";
import { StatusWord } from "@ui/StatusWord/StatusWord";
import {
  DEFAULT_DISCORD_BOT_PREFERENCES,
  DEFAULT_DISCORD_BOT_STATUS,
  discordBotEnableBlockedReason,
  formatDiscordRoleIds,
  parseDiscordRoleIds,
  type DiscordBotPreferences,
  type DiscordBotStatus,
} from "@shared/settings/discord-bot";
import { discordBotStatusLabel, discordBotStatusTone } from "../model/discordBotSettingsModel";
import classes from "../SettingsPage.module.css";

export function SettingsDiscordBotSection(): ReactElement {
  const [draft, setDraft] = useState<DiscordBotPreferences>(DEFAULT_DISCORD_BOT_PREFERENCES);
  const [roleDraft, setRoleDraft] = useState("");
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [status, setStatus] = useState<DiscordBotStatus>(DEFAULT_DISCORD_BOT_STATUS);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [message, setMessage] = useState<{ color: "red" | "ok"; text: string } | null>(null);
  const persistGeneration = useRef(0);

  const applySnapshot = (
    preferences: DiscordBotPreferences,
    nextStatus: DiscordBotStatus,
    nextTokenConfigured: boolean,
  ): void => {
    setDraft({ ...preferences, token: "" });
    setRoleDraft(formatDiscordRoleIds(preferences.roleIds));
    setTokenConfigured(nextTokenConfigured);
    setStatus(nextStatus);
  };

  useEffect(() => {
    let active = true;
    void window.api.getDiscordBot().then((result) => {
      if (!active) return;
      if (result.ok) applySnapshot(result.data.preferences, result.data.status, result.data.tokenConfigured);
      else setMessage({ color: "red", text: result.error });
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const timer = window.setInterval(() => {
      void window.api.getDiscordBot().then((result) => {
        if (active && result.ok) setStatus(result.data.status);
      });
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [ready]);

  const persist = async (next: DiscordBotPreferences): Promise<void> => {
    const generation = ++persistGeneration.current;
    setBusy("save");
    setMessage(null);
    const result = await window.api.setDiscordBot(next);
    if (generation !== persistGeneration.current) return;
    setBusy(null);
    if (!result.ok) {
      setMessage({ color: "red", text: result.error });
      const latest = await window.api.getDiscordBot();
      if (generation !== persistGeneration.current) return;
      if (latest.ok) applySnapshot(latest.data.preferences, latest.data.status, latest.data.tokenConfigured);
      return;
    }
    applySnapshot(result.data.preferences, result.data.status, result.data.tokenConfigured);
  };

  const currentDraft = (): DiscordBotPreferences => ({
    ...draft,
    roleIds: parseDiscordRoleIds(roleDraft),
  });

  const persistDraft = (): void => {
    const next = currentDraft();
    setDraft(next);
    void persist(next);
  };

  const setEnabled = (enabled: boolean): void => {
    const next = { ...currentDraft(), enabled };
    if (enabled) {
      const blocked = discordBotEnableBlockedReason(next, { tokenConfigured });
      if (blocked !== null) {
        setMessage({ color: "red", text: blocked });
        return;
      }
    }
    setDraft(next);
    void persist(next);
  };

  const test = async (): Promise<void> => {
    const next = currentDraft();
    const blocked = discordBotEnableBlockedReason(next, { tokenConfigured });
    if (blocked !== null) {
      setMessage({ color: "red", text: blocked });
      return;
    }
    setBusy("test");
    setMessage(null);
    const result = await window.api.testDiscordBot(next);
    setBusy(null);
    if (!result.ok) {
      setMessage({ color: "red", text: result.error });
      return;
    }
    setMessage({ color: "ok", text: "Bot can see that private channel." });
  };

  return (
    <AppSurfaceCard
      tone="flat"
      padding="sm"
      radius={0}
      className={classes.discordConnectionCard}
      data-discord-bot-controls
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Text size="sm" fw={600}>
            Server controls
          </Text>
          <Text size="xs" c="dimmed" mt={2}>
            Connect your Discord bot while YARK is running. Slash commands arrive in a later update. Webhook alerts stay
            separate.
          </Text>
        </div>
        <Group gap="xs" wrap="nowrap">
          <StatusWord
            tone={discordBotStatusTone(status.state, draft.enabled)}
            processing={status.state === "connecting"}
          >
            {discordBotStatusLabel(status, draft.enabled)}
          </StatusWord>
          <Switch
            checked={draft.enabled}
            disabled={!ready || busy !== null}
            aria-label="Discord server controls"
            onChange={(event) => setEnabled(event.currentTarget.checked)}
          />
        </Group>
      </Group>

      <Stack gap="sm" mt="sm">
        <PasswordInput
          label="Bot token"
          placeholder={
            tokenConfigured
              ? "Saved. Paste a new token to replace it."
              : "Paste the token from the Discord Developer Portal"
          }
          value={draft.token}
          disabled={!ready || busy === "save"}
          onChange={(event) => {
            const token = event.currentTarget.value;
            setDraft((current) => ({ ...current, token }));
            setMessage(null);
          }}
          onBlur={persistDraft}
        />
        <Group align="flex-end" gap="sm" wrap="nowrap" className={classes.discordConnectionFields}>
          <TextInput
            className={classes.discordWebhookField}
            label="Server ID"
            placeholder="Discord server snowflake"
            value={draft.guildId}
            disabled={!ready || busy === "save"}
            onChange={(event) => {
              const guildId = event.currentTarget.value;
              setDraft((current) => ({ ...current, guildId }));
            }}
            onBlur={persistDraft}
          />
          <TextInput
            className={classes.discordWebhookField}
            label="Private channel ID"
            placeholder="Channel snowflake"
            value={draft.channelId}
            disabled={!ready || busy === "save"}
            onChange={(event) => {
              const channelId = event.currentTarget.value;
              setDraft((current) => ({ ...current, channelId }));
            }}
            onBlur={persistDraft}
          />
        </Group>
        <TextInput
          label="Allowed role IDs"
          description="Comma-separated. Commands will only honor these roles."
          placeholder="Role snowflake, …"
          value={roleDraft}
          disabled={!ready || busy === "save"}
          onChange={(event) => setRoleDraft(event.currentTarget.value)}
          onBlur={persistDraft}
        />
        <Group gap="sm">
          <Button
            variant="default"
            disabled={!ready || busy !== null}
            loading={busy === "test"}
            onClick={() => void test()}
          >
            Test connection
          </Button>
        </Group>
        <Text size="xs" c="dimmed">
          Invite the bot with the applications.commands scope. Developer Mode in Discord lets you copy IDs. The channel
          must hide View Channel from @everyone. YARK must stay open, including in the tray.
        </Text>
      </Stack>

      {status.state === "error" && status.error !== null && (
        <AppAlert color="red" mt="sm">
          {status.error}
        </AppAlert>
      )}
      {message !== null && (
        <AppAlert color={message.color} mt="sm">
          {message.text}
        </AppAlert>
      )}
    </AppSurfaceCard>
  );
}
