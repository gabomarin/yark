import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { AppProviders } from "@app/AppProviders";
import { DEFAULT_LOG_RETENTION_SETTINGS } from "@shared/settings/log-retention";
import type { SteamCmdStatus } from "@shared/types";
import { SETTINGS_CATEGORY_STORAGE_KEY, DEFAULT_BASE_FOLDER_STORAGE_KEY } from "./settingsModel";
import { SETTINGS_PANEL_SCROLL_SELECTOR, STEAMCMD_PATH_SELECTOR } from "./settingsTestIds";
import { SettingsPage } from "./SettingsPage";

const readyStatus: SteamCmdStatus = {
  detected: true,
  executablePath: "C:/steamcmd/steamcmd.exe",
  depotCacheDir: "C:/steamcmd/steamapps/depotcache",
  contentCacheDir: "C:/steamcmd/asa_content_cache",
  busy: false,
  running: false,
  operation: null,
  serverId: null,
  startedAt: null,
  pid: null,
  progressPercent: null,
  progressLabel: null,
  progressBytesDownloaded: null,
  progressBytesTotal: null,
  lastLine: null,
  queuedCount: 0,
  criticalJobs: [],
  checkedAt: "2026-07-23T00:00:00.000Z",
};

function stubSettingsApi(overrides: Record<string, unknown> = {}): void {
  vi.stubGlobal("api", {
    listAppDataFolders: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    openAppDataFolder: vi.fn(),
    pickPath: vi.fn(),
    getDesktopShellPreferences: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        closeWindowToTray: true,
        startWithWindows: false,
        trayCloseHintDismissed: false,
        osNotifyEnabled: true,
        osNotifyCrash: true,
        osNotifySteamCmd: true,
        osNotifyYarkUpdate: true,
      },
    }),
    setCloseWindowToTray: vi.fn().mockResolvedValue({ ok: true, data: true }),
    setStartWithWindows: vi.fn().mockResolvedValue({ ok: true, data: false }),
    setTrayCloseHintDismissed: vi.fn().mockResolvedValue({ ok: true, data: false }),
    setOsNotifyEnabled: vi.fn().mockResolvedValue({ ok: true, data: true }),
    setOsNotifyCrash: vi.fn().mockResolvedValue({ ok: true, data: true }),
    setOsNotifySteamCmd: vi.fn().mockResolvedValue({ ok: true, data: true }),
    setOsNotifyYarkUpdate: vi.fn().mockResolvedValue({ ok: true, data: true }),
    getDiscordWebhook: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        enabled: false,
        webhookUrl: "",
        events: {
          serverStarted: true,
          serverStopped: true,
          serverClosedByUser: false,
          serverCrashed: true,
          updateStarted: true,
          updateCompleted: true,
          updateFailed: true,
        },
        customMessages: {},
      },
    }),
    setDiscordWebhook: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        enabled: false,
        webhookUrl: "",
        events: {
          serverStarted: true,
          serverStopped: true,
          serverClosedByUser: false,
          serverCrashed: true,
          updateStarted: true,
          updateCompleted: true,
          updateFailed: true,
        },
        customMessages: {},
      },
    }),
    testDiscordWebhook: vi.fn().mockResolvedValue({ ok: true, data: undefined }),
    getDiscordBot: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        preferences: { enabled: false, token: "", guildId: "", channelId: "", roleIds: [] },
        tokenConfigured: false,
        status: { state: "offline", error: null, botTag: null },
      },
    }),
    setDiscordBot: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        preferences: { enabled: false, token: "", guildId: "", channelId: "", roleIds: [] },
        tokenConfigured: false,
        status: { state: "offline", error: null, botTag: null },
      },
    }),
    testDiscordBot: vi.fn().mockResolvedValue({
      ok: true,
      data: { state: "ready", error: null, botTag: "YARK#0001" },
    }),
    getAppUpdateStatus: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        phase: "idle",
        currentVersion: "0.1.0",
        availableVersion: null,
        percent: null,
        error: null,
        isPackaged: true,
        releasePageUrl: "https://github.com/gabomarin/yark/releases",
        releaseNotesUrl: null,
        installBlockedReason: "not-ready",
        installBlockedMessage: "Download the update before restarting to install.",
      },
    }),
    checkForAppUpdate: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        phase: "up-to-date",
        currentVersion: "0.1.0",
        availableVersion: null,
        percent: null,
        error: null,
        isPackaged: true,
        releasePageUrl: "https://github.com/gabomarin/yark/releases",
        releaseNotesUrl: null,
        installBlockedReason: "not-ready",
        installBlockedMessage: "Download the update before restarting to install.",
      },
    }),
    downloadAppUpdate: vi.fn(),
    installAppUpdate: vi.fn(),
    openYarkReleaseNotes: vi.fn().mockResolvedValue({ ok: true, data: undefined }),
    getLastSeenChangelogVersion: vi.fn().mockResolvedValue({ ok: true, data: "0.1.0" }),
    setLastSeenChangelogVersion: vi.fn().mockResolvedValue({ ok: true, data: "0.1.0" }),
    onAppUpdate: vi.fn().mockReturnValue(() => undefined),
    getLogRetentionSettings: vi.fn().mockResolvedValue({
      ok: true,
      data: { ...DEFAULT_LOG_RETENTION_SETTINGS },
    }),
    setLogRetentionSettings: vi.fn().mockImplementation(async (settings) => ({
      ok: true,
      data: settings,
    })),
    previewLogCleanup: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        items: [],
        totalBytes: 0,
        byCategory: [
          { category: "events", count: 0, bytes: 0 },
          { category: "updateLogs", count: 0, bytes: 0 },
        ],
        byServer: [],
      },
    }),
    runLogCleanup: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        deleted: 0,
        freedBytes: 0,
        byCategory: [
          { category: "events", deleted: 0, bytes: 0 },
          { category: "updateLogs", deleted: 0, bytes: 0 },
        ],
        skipped: [],
        failed: [],
      },
    }),
    ...overrides,
  });
}

async function openCategory(user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> {
  const nav = screen.getByRole("navigation", { name: "Settings categories" });
  await user.click(within(nav).getByRole("button", { name: label }));
}

function defaultSettingsProps(
  overrides: Partial<ComponentProps<typeof SettingsPage>> = {},
): ComponentProps<typeof SettingsPage> {
  return {
    appVersion: "0.1.0",
    steamCmdStatus: readyStatus,
    servers: [],
    installationInfo: new Map(),
    onOpenServer: vi.fn(),
    openNativeTerminalOnStart: false,
    onOpenNativeTerminalOnStartChange: vi.fn(),
    uiDensity: "compact",
    onUiDensityChange: vi.fn(),
    family: "fluent",
    onFamilyChange: vi.fn(),
    scheme: "dark",
    onSchemeChange: vi.fn(),
    workspacePanels: "auto",
    onWorkspacePanelsChange: vi.fn(),
    backgroundImage: true,
    onBackgroundImageChange: vi.fn(),
    defaultBaseFolder: null,
    onDefaultBaseFolderChange: vi.fn(),
    onPickSteamCmdPath: vi.fn(),
    onInstallSteamCmd: vi.fn(),
    onOpenSteamCmdCache: vi.fn(),
    onClearSteamCmdCache: vi.fn(),
    desktopShell: {
      closeWindowToTray: true,
      startWithWindows: false,
      trayCloseHintDismissed: false,
      osNotifyEnabled: true,
      osNotifyCrash: true,
      osNotifySteamCmd: true,
      osNotifyYarkUpdate: true,
      desktopShellReady: true,
      onCloseWindowToTrayChange: vi.fn(),
      onStartWithWindowsChange: vi.fn(),
      onTrayCloseHintDismissedChange: vi.fn(),
      onOsNotifyEnabledChange: vi.fn(),
      onOsNotifyCrashChange: vi.fn(),
      onOsNotifySteamCmdChange: vi.fn(),
      onOsNotifyYarkUpdateChange: vi.fn(),
      shellError: null,
      clearShellError: vi.fn(),
    },
    ...overrides,
  };
}

function renderSettings(overrides: Partial<ComponentProps<typeof SettingsPage>> = {}) {
  return render(
    <AppProviders>
      <SettingsPage {...defaultSettingsProps(overrides)} />
    </AppProviders>,
  );
}

describe("SettingsPage", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.removeItem(SETTINGS_CATEGORY_STORAGE_KEY);
    window.localStorage.removeItem(DEFAULT_BASE_FOLDER_STORAGE_KEY);
    vi.restoreAllMocks();
  });

  it("lands on General and keeps SteamCMD off-screen until that category", async () => {
    stubSettingsApi();
    renderSettings();

    expect(screen.getByRole("heading", { name: "General" })).toBeInTheDocument();
    expect(document.querySelector(STEAMCMD_PATH_SELECTOR)).toBeNull();

    const user = userEvent.setup();
    await openCategory(user, "SteamCMD");
    expect(document.querySelector(STEAMCMD_PATH_SELECTOR)).toHaveTextContent("C:/steamcmd/steamcmd.exe");
  });

  it("opens SteamCMD with Enter on the focused category nav (#477)", async () => {
    const user = userEvent.setup();
    stubSettingsApi();
    renderSettings();

    const nav = screen.getByRole("navigation", { name: "Settings categories" });
    within(nav).getByRole("button", { name: "SteamCMD" }).focus();
    await user.keyboard("{Enter}");
    expect(document.querySelector(STEAMCMD_PATH_SELECTOR)).toBeInTheDocument();
  });

  it("opens the SteamCMD category when focusSteamCmd is set", () => {
    stubSettingsApi();
    const onSteamCmdFocused = vi.fn();
    renderSettings({
      steamCmdStatus: { ...readyStatus, detected: false, executablePath: null },
      focusSteamCmd: true,
      onSteamCmdFocused,
    });

    expect(document.querySelector(STEAMCMD_PATH_SELECTOR)).toBeInTheDocument();
    expect(onSteamCmdFocused).toHaveBeenCalled();
  });

  it("remembers the last Settings category after leaving and returning", async () => {
    const user = userEvent.setup();
    stubSettingsApi();
    renderSettings();
    await openCategory(user, "Log files");
    expect(screen.getByText("Log retention")).toBeInTheDocument();

    cleanup();
    stubSettingsApi();
    renderSettings();
    expect(screen.getByText("Log retention")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "General" })).not.toBeInTheDocument();
  });

  it("opens SteamCMD from a deep link even when Logs was the last category", () => {
    window.localStorage.setItem(SETTINGS_CATEGORY_STORAGE_KEY, JSON.stringify("logs"));
    stubSettingsApi();
    const onSteamCmdFocused = vi.fn();
    renderSettings({
      steamCmdStatus: { ...readyStatus, detected: false, executablePath: null },
      focusSteamCmd: true,
      onSteamCmdFocused,
    });

    expect(document.querySelector(STEAMCMD_PATH_SELECTOR)).toBeInTheDocument();
    expect(onSteamCmdFocused).toHaveBeenCalled();
  });

  it("returns to General when the setup wizard close token increments", async () => {
    const user = userEvent.setup();
    stubSettingsApi();
    const view = renderSettings({ landOnGeneralToken: 0 });
    await openCategory(user, "Log files");
    expect(screen.getByText("Log retention")).toBeInTheDocument();

    view.rerender(
      <AppProviders>
        <SettingsPage {...defaultSettingsProps({ landOnGeneralToken: 1 })} />
      </AppProviders>,
    );

    expect(screen.getByRole("heading", { name: "General" })).toBeInTheDocument();
  });

  it("offers the setup assistant when the parent provides the callback", async () => {
    const user = userEvent.setup();
    const onRunSetupAgain = vi.fn();
    stubSettingsApi();
    renderSettings({ onRunSetupAgain });

    await user.click(screen.getByRole("button", { name: /open setup assistant/i }));
    expect(onRunSetupAgain).toHaveBeenCalledTimes(1);
  });

  it("resets panel scroll when switching categories", async () => {
    const user = userEvent.setup();
    stubSettingsApi();
    renderSettings();

    const panel = document.querySelector<HTMLElement>(SETTINGS_PANEL_SCROLL_SELECTOR);
    expect(panel).not.toBeNull();
    panel!.scrollTop = 240;
    await openCategory(user, "Profiles");
    expect(panel).toHaveProperty("scrollTop", 0);
  });

  it("keeps display size, theme family, theme and server panels together in Appearance (#PUX-004, #PUX-005-B)", async () => {
    const user = userEvent.setup();
    const onUiDensityChange = vi.fn();
    const onFamilyChange = vi.fn();
    const onSchemeChange = vi.fn();
    const onWorkspacePanelsChange = vi.fn();
    stubSettingsApi();

    renderSettings({
      onUiDensityChange,
      family: "fluent",
      onFamilyChange,
      scheme: "dark",
      onSchemeChange,
      workspacePanels: "auto",
      onWorkspacePanelsChange,
    });

    await openCategory(user, "Appearance");
    expect(document.querySelector("[data-settings-appearance]")).not.toBeNull();
    expect(screen.getByLabelText("Display size")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(onUiDensityChange).toHaveBeenCalledWith("comfortable");

    expect(screen.getByLabelText("Theme family")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Plasma Breeze" }));
    expect(onFamilyChange).toHaveBeenCalledWith("plasma-breeze");

    expect(screen.getByLabelText("Color scheme")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    expect(onSchemeChange).not.toHaveBeenCalled();

    expect(screen.getByLabelText("Server panels")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Drawers" }));
    expect(onWorkspacePanelsChange).toHaveBeenCalledWith("drawers");
  });

  it("lists the active family's scheme variants in Appearance (#PUX-005-B)", async () => {
    const user = userEvent.setup();
    stubSettingsApi();

    renderSettings({ family: "plasma-breeze", scheme: "light" });

    await openCategory(user, "Appearance");
    expect(screen.getByRole("radio", { name: "Breeze Light" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Breeze Dark" })).toBeInTheDocument();
  });

  it("shows the background image switch only for Glassy", async () => {
    const user = userEvent.setup();
    const onBackgroundImageChange = vi.fn();
    stubSettingsApi();

    const view = renderSettings({ family: "fluent", backgroundImage: true, onBackgroundImageChange });
    await openCategory(user, "Appearance");
    expect(screen.queryByRole("switch", { name: "Background image" })).not.toBeInTheDocument();

    view.rerender(
      <AppProviders>
        <SettingsPage {...defaultSettingsProps({ family: "glassy", backgroundImage: true, onBackgroundImageChange })} />
      </AppProviders>,
    );
    const toggle = screen.getByRole("switch", { name: "Background image" });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(onBackgroundImageChange).toHaveBeenCalledWith(false);
  });
});
