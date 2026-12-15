import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "@app/AppProviders";
import { setupUser } from "@renderer/test/setupUser";
import { ServerWorkspacePage, type RconHistoryEntry } from "./ServerWorkspacePage";
import type { PlayerListState } from "./components/RconPanel/PlayerListSection";
import type { IniFileFingerprints, ServerIniPayload } from "@shared/types";
import type { SendRconResult } from "./serverWorkspaceTypes";

const rconOk = (): Promise<SendRconResult> => Promise.resolve({ ok: true, response: null, error: null });

/** Stable mock fingerprints (renderer tests must not import node:crypto). */
function fingerprintIniPayload(payload: ServerIniPayload): IniFileFingerprints {
  return {
    gameUserSettings: `gus:${payload.gameUserSettings.length}`.padEnd(24, "0").slice(0, 24),
    game: `game:${payload.game.length}`.padEnd(24, "0").slice(0, 24),
  };
}

const serverA = {
  id: "srv-a",
  name: "The Island",
  map: "TheIsland_WP",
  installDir: "C:/ARK/TheIsland",
  sessionName: "Island",
  maxPlayers: 70,
  gamePort: 7777,
  queryPort: 27015,
  rconPort: 27020,
  serverPassword: null,
  adminPassword: "admin",
  clusterId: "cluster-1",
  clusterDir: "C:/ARK/Cluster",
  extraArgs: [],
  mods: ["111"],
  enabled: true,
  autoStart: false,
  useAsaApi: false,
  useAsaApiLoader: false,
  createdAt: "2026-07-23T00:00:00.000Z",
  updatedAt: "2026-07-23T00:00:00.000Z",
};

const serverB = {
  ...serverA,
  id: "srv-b",
  name: "Scorched Earth",
  map: "ScorchedEarth_WP",
  mods: [],
};

const EMPTY_PLAYER_LIST: PlayerListState = {
  players: [],
  error: null,
  loading: false,
};
const playerListHandlers = {
  onRconTabFocusChanged: vi.fn(async () => undefined),
  onRefreshPlayers: vi.fn(async () => undefined),
  onKickPlayer: vi.fn(async () => true),
  onBanPlayer: vi.fn(async () => true),
  onClearRconHistory: vi.fn(),
};

async function openWorkspaceTab(user: ReturnType<typeof setupUser>, name: string): Promise<void> {
  await user.click(screen.getByRole("tab", { name }));
}

function renderWorkspace(
  onSelectServer = vi.fn(),
  onSendRcon = vi.fn(rconOk),
  rconHistory: RconHistoryEntry[] = [],
  extra: {
    onBack?: () => void;
    onRegisterLeaveGuard?: (guard: ((action: () => void) => void) | null) => void;
    onServerUpdated?: () => void;
  } = {},
): void {
  render(
    <AppProviders>
      <ServerWorkspacePage
        servers={[serverA, serverB]}
        selectedServerId={serverA.id}
        statuses={new Map()}
        installationInfo={new Map()}
        events={[]}
        rconHistory={rconHistory}
        playerList={EMPTY_PLAYER_LIST}
        onSelectServer={onSelectServer}
        onBack={extra.onBack ?? vi.fn()}
        onRegisterLeaveGuard={extra.onRegisterLeaveGuard}
        onStartServer={vi.fn()}
        onStopServer={vi.fn()}
        onRestartServer={vi.fn()}
        onKillServer={vi.fn()}
        onOpenFolder={vi.fn()}
        onInstallFiles={vi.fn()}
        onUpdateNow={vi.fn()}
        onVerifyFiles={vi.fn()}
        onSendRcon={onSendRcon}
        {...playerListHandlers}
        onCopyConfiguration={vi.fn()}
        onServerUpdated={extra.onServerUpdated ?? vi.fn()}
      />
    </AppProviders>,
  );
}

describe("ServerWorkspacePage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.stubGlobal("api", {
      getPublicIp: vi.fn(async () => ({ ok: true, data: "203.0.113.5" })),
      readServerIni: vi.fn(async (serverId: string) => {
        const payload = {
          gameUserSettings: `[SessionSettings]\nSessionName=Island\nPort=7777\nQueryPort=27015\n\n[ServerSettings]\nRCONEnabled=True\nRCONPort=27020\nServerAdminPassword=admin\nServerPassword=\nXPMultiplier=1.5\nAllowFlyerCarryPVE=True\n`,
          game: `[/Script/ShooterGame.ShooterGameMode]\nXPMultiplier=1.0\n`,
        };
        return {
          ok: true as const,
          data: {
            serverId,
            gameUserSettingsPath: `C:/ARK/${serverId}/GameUserSettings.ini`,
            gameIniPath: `C:/ARK/${serverId}/Game.ini`,
            gameUserSettingsExisted: true,
            gameIniExisted: true,
            pending: false,
            pendingUpdatedAt: null,
            payload,
            fingerprints: fingerprintIniPayload(payload),
          },
        };
      }),
      saveServerIni: vi.fn(async (_serverId: string, payload: { gameUserSettings: string; game: string }) => ({
        ok: true,
        data: {
          valid: true,
          issues: [],
          diff: [],
          changedCount: 1,
          pending: false,
          fingerprints: fingerprintIniPayload(payload),
        },
      })),
      saveServerIniSemantic: vi.fn(async (_serverId: string, ops: unknown[]) => {
        const payload = {
          gameUserSettings: `[SessionSettings]\nSessionName=Island\nPort=7777\nQueryPort=27015\n\n[ServerSettings]\nRCONEnabled=True\nRCONPort=27020\nServerAdminPassword=admin\nServerPassword=\nXPMultiplier=1.5\nAllowFlyerCarryPVE=True\n`,
          game: `[/Script/ShooterGame.ShooterGameMode]\nXPMultiplier=1.0\n`,
        };
        return {
          ok: true as const,
          data: {
            valid: true,
            issues: [],
            diff: [],
            changedCount: Array.isArray(ops) ? ops.length : 0,
            pending: false,
            fingerprints: fingerprintIniPayload(payload),
            payload,
          },
        };
      }),
      onServerIniChanged: vi.fn(() => () => undefined),
      previewServerIni: vi.fn(async () => ({
        ok: true,
        data: { valid: true, issues: [], diff: [], changedCount: 1 },
      })),
      openServerIniInEditor: vi.fn(async () => ({ ok: true, data: undefined })),
      updateServer: vi.fn(async () => ({ ok: true, data: serverA })),
      updateServerPatch: vi.fn(async () => ({ ok: true, data: serverA })),
      listBackups: vi.fn(async () => ({ ok: true, data: [] })),
      listServerLogs: vi.fn(async (serverId: string) => ({
        ok: true as const,
        data: {
          serverId,
          updateFiles: [],
          backups: [],
          events: [],
          runtimeLogLines: [],
        },
      })),
      getBackupPolicy: vi.fn(async (serverId: string) => ({
        ok: true,
        data: {
          serverId,
          enabled: false,
          intervalMinutes: 60,
          retainCountWorld: 20,
          retainCountPlayers: 20,
          retainCountIni: 10,
          backupDir: null,
          protectNewManualWorld: false,
          protectNewManualIni: false,
          updatedAt: "2026-07-24T00:00:00.000Z",
        },
      })),
      resolveBackupRoot: vi.fn(async () => ({
        ok: true,
        data: "C:/ARK/TheIsland/Backups",
      })),
      createManualBackup: vi.fn(),
      deleteBackups: vi.fn(),
      restoreBackup: vi.fn(),
      setBackupPolicy: vi.fn(),
      openBackupFolder: vi.fn(),
      openBackupRoot: vi.fn(),
      exportBackup: vi.fn(),
      importBackup: vi.fn(),
      pickPath: vi.fn(),
      getModMetadata: vi.fn(async (modId: string) => ({
        ok: true,
        data: {
          id: modId,
          name: `Mod ${modId}`,
          summary: "Test",
          thumbnailUrl: null,
          authors: [],
          downloadCount: 0,
          dateModified: new Date(0).toISOString(),
          curseforgeUrl: `https://www.curseforge.com/ark-survival-ascended/search?search=${modId}`,
          slug: modId,
        },
      })),
      getModsMetadata: vi.fn(async (modIds: string[]) => ({
        ok: true,
        data: modIds.map((modId) => ({
          id: modId,
          name: `Mod ${modId}`,
          summary: "Test",
          thumbnailUrl: null,
          authors: [],
          downloadCount: 0,
          dateModified: new Date(0).toISOString(),
          curseforgeUrl: `https://www.curseforge.com/ark-survival-ascended/search?search=${modId}`,
          slug: modId,
        })),
      })),
      searchMods: vi.fn(async () => ({
        ok: true,
        data: { items: [], pagination: { index: 0, pageSize: 50, resultCount: 0, totalCount: 0 } },
      })),
      getModByReference: vi.fn(),
      openCurseForgeMod: vi.fn(async () => ({ ok: true, data: undefined })),
      getRconStatus: vi.fn(async (serverId: string) => ({
        ok: true,
        data: {
          serverId,
          status: "connected",
          lastError: null,
        },
      })),
      retryRconConnection: vi.fn(async () => ({ ok: true, data: undefined })),
      notifyRconTabFocus: vi.fn(async () => ({ ok: true, data: [] })),
      refreshPlayerList: vi.fn(async () => ({ ok: true, data: [] })),
      kickPlayer: vi.fn(async () => ({ ok: true, data: "" })),
      banPlayer: vi.fn(async () => ({ ok: true, data: "" })),
      listBannedPlayers: vi.fn(async () => ({ ok: true, data: [] })),
      openBanListFile: vi.fn(async () => ({ ok: true, data: undefined })),
      unbanPlayer: vi.fn(async () => ({
        ok: true,
        data: { banned: [], warning: null },
      })),
      getAdminList: vi.fn(async () => ({
        ok: true,
        data: {
          mode: "local" as const,
          adminListUrl: "",
          updateAllowedCheatersInterval: 600,
          entries: [],
          listError: null,
          filePath: "C:\\ARK\\ShooterGame\\Saved\\AllowedCheaterAccountIDs.txt",
          fileExists: true,
          fileByteLength: 0,
        },
      })),
      setAdminList: vi.fn(async () => ({
        ok: true,
        data: {
          mode: "local" as const,
          adminListUrl: "",
          updateAllowedCheatersInterval: 600,
          entries: [],
          listError: null,
          filePath: "C:\\ARK\\ShooterGame\\Saved\\AllowedCheaterAccountIDs.txt",
          fileExists: true,
          fileByteLength: 0,
        },
      })),
      validateAdminListUrl: vi.fn(async () => ({
        ok: true,
        data: { count: 0, ids: [] },
      })),
      learnAdminListNames: vi.fn(async () => ({
        ok: true,
        data: { updated: 0 },
      })),
      onRconStatusChanged: vi.fn(() => () => undefined),
      onPlayerListUpdated: vi.fn(() => () => undefined),
      getAppUpdateStatus: vi.fn(async () => ({
        ok: true as const,
        data: {
          phase: "idle" as const,
          currentVersion: "0.1.0",
          availableVersion: null,
          percent: null,
          error: null,
          isPackaged: false,
          releasePageUrl: "https://github.com/gabomarin/yark/releases",
          releaseNotesUrl: null,
          installBlockedReason: "dev" as const,
          installBlockedMessage: "Install is only available in the packaged Windows app.",
        },
      })),
      checkForAppUpdate: vi.fn(async () => ({
        ok: true as const,
        data: {
          phase: "up-to-date" as const,
          currentVersion: "0.1.0",
          availableVersion: null,
          percent: null,
          error: null,
          isPackaged: false,
          releasePageUrl: "https://github.com/gabomarin/yark/releases",
          releaseNotesUrl: null,
          installBlockedReason: "dev" as const,
          installBlockedMessage: "Install is only available in the packaged Windows app.",
        },
      })),
      downloadAppUpdate: vi.fn(async () => ({
        ok: false as const,
        error: "not packaged",
      })),
      installAppUpdate: vi.fn(async () => ({
        ok: false as const,
        error: "not packaged",
      })),
      openYarkReleaseNotes: vi.fn(async () => ({ ok: true as const, data: undefined })),
      onAppUpdate: vi.fn(() => () => undefined),
      getClusterIniTemplate: vi.fn(async () => ({ ok: true as const, data: null })),
      previewClusterIniSeed: vi.fn(async () => ({
        ok: true as const,
        data: {
          operation: "seed" as const,
          clusterId: "cluster-1",
          serverId: "srv-a",
          serverName: "The Island",
          preview: { valid: true, issues: [], diff: [], changedCount: 2 },
          files: { gameUserSettings: true, game: true },
        },
      })),
      previewClusterIniRestore: vi.fn(async () => ({
        ok: true as const,
        data: {
          operation: "restore" as const,
          clusterId: "cluster-1",
          serverId: "srv-a",
          serverName: "The Island",
          preview: { valid: true, issues: [], diff: [], changedCount: 2 },
          files: { gameUserSettings: true, game: true },
        },
      })),
      seedClusterIniFromTemplate: vi.fn(async () => ({
        ok: true as const,
        data: {
          operation: "seed" as const,
          clusterId: "cluster-1",
          serverId: "srv-a",
          preview: { valid: true, issues: [], diff: [], changedCount: 2 },
          files: { gameUserSettings: true, game: true },
          template: {
            clusterId: "cluster-1",
            payload: { gameUserSettings: "", game: "" },
            updatedAt: "2026-08-16T00:00:00.000Z",
          },
          backupId: null,
          snapshotDir: null,
        },
      })),
      restoreClusterIniFromTemplate: vi.fn(async () => ({
        ok: true as const,
        data: {
          operation: "restore" as const,
          clusterId: "cluster-1",
          serverId: "srv-a",
          preview: { valid: true, issues: [], diff: [], changedCount: 2 },
          files: { gameUserSettings: true, game: true },
          template: {
            clusterId: "cluster-1",
            payload: { gameUserSettings: "", game: "" },
            updatedAt: "2026-08-16T00:00:00.000Z",
          },
          backupId: null,
          snapshotDir: null,
        },
      })),
    });
  });

  it("renders workspace with server list and allows switching servers", async () => {
    const user = setupUser();
    const onSelectServer = vi.fn();

    renderWorkspace(onSelectServer);

    expect(screen.getByText("All servers")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The Island" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Server" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "INI Files" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Backups" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Mods" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Configuration wizard" })).toBeVisible();

    // List item title (Map select also shows official label "Scorched Earth").
    await user.click(screen.getByTitle("Scorched Earth"));
    expect(onSelectServer).toHaveBeenCalledWith("srv-b");
  });

  it("renders the RCON tab with quick commands and sends commands", async () => {
    const user = setupUser();
    const onSendRcon = vi.fn(rconOk);
    render(
      <AppProviders>
        <ServerWorkspacePage
          servers={[serverA, serverB]}
          selectedServerId={serverA.id}
          statuses={
            new Map([
              [
                serverA.id,
                {
                  serverId: serverA.id,
                  status: "running",
                  processLive: true,
                  pid: 42,
                  startedAt: "2026-07-23T00:00:00.000Z",
                  lastError: null,
                },
              ],
            ])
          }
          installationInfo={new Map()}
          events={[]}
          rconHistory={[]}
          playerList={EMPTY_PLAYER_LIST}
          onSelectServer={vi.fn()}
          onBack={vi.fn()}
          onStartServer={vi.fn()}
          onStopServer={vi.fn()}
          onRestartServer={vi.fn()}
          onKillServer={vi.fn()}
          onOpenFolder={vi.fn()}
          onInstallFiles={vi.fn()}
          onUpdateNow={vi.fn()}
          onVerifyFiles={vi.fn()}
          onSendRcon={onSendRcon}
          {...playerListHandlers}
          onCopyConfiguration={vi.fn()}
          onServerUpdated={vi.fn()}
        />
      </AppProviders>,
    );

    await openWorkspaceTab(user, "RCON");

    expect(screen.getByText(/Admin commands for the active server/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/rcon command/i)).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.getByText("Banned")).toBeInTheDocument();
    expect(screen.getByText("Console history")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "SaveWorld" }));
    expect(onSendRcon).toHaveBeenLastCalledWith("srv-a", "SaveWorld");
    const input = screen.getByLabelText(/rcon command/i);
    await user.clear(input);
    await user.type(input, "cheat ListPlayers");
    await user.click(screen.getByRole("button", { name: /^Send$/i }));

    expect(onSendRcon).toHaveBeenLastCalledWith("srv-a", "cheat ListPlayers");

    await user.click(screen.getByRole("button", { name: "ServerChat" }));
    expect(input).toHaveValue("ServerChat ");
  });

  it("confirms before leaving INI Files with unsaved changes (#299)", async () => {
    const user = setupUser();
    renderWorkspace();

    await user.click(screen.getByRole("tab", { name: "INI Files" }));
    const xp = await screen.findByDisplayValue("1.5");
    fireEvent.change(xp, { target: { value: "2" } });
    await user.click(screen.getByRole("tab", { name: "Server" }));

    expect(screen.getByText(/^ini modified$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save and continue/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "INI Files" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("button", { name: /keep editing/i }));
    expect(screen.getByRole("tab", { name: "INI Files" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("tab", { name: "Server" }));
    await user.click(screen.getByRole("button", { name: /discard and continue/i }));
    expect(screen.getByRole("tab", { name: "Server" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Configuration wizard" })).toBeEnabled();
  });

  it("confirms before shell leave discards a dirty Server-tab profile (#299)", async () => {
    const user = setupUser();
    const onLeave = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;

    renderWorkspace(vi.fn(), vi.fn(rconOk), [], {
      onRegisterLeaveGuard: (guard) => {
        leaveGuard = guard;
      },
    });

    await user.type(await screen.findByRole("textbox", { name: /^name$/i }), " X");
    expect(leaveGuard).not.toBeNull();

    act(() => leaveGuard?.(onLeave));

    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getByText(/unsaved server changes/i)).toBeInTheDocument();
    expect(screen.getByText(/unsaved server profile changes/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save and continue/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /keep editing/i }));
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: "Server" })).toHaveAttribute("aria-selected", "true");

    act(() => leaveGuard?.(onLeave));
    await user.click(screen.getByRole("button", { name: /discard and continue/i }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("does not confirm shell leave when the Server tab is pristine (#299)", async () => {
    const onLeave = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;

    renderWorkspace(vi.fn(), vi.fn(rconOk), [], {
      onRegisterLeaveGuard: (guard) => {
        leaveGuard = guard;
      },
    });

    await screen.findByRole("heading", { name: "Server information" });
    act(() => leaveGuard?.(onLeave));

    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByText(/unsaved server changes/i)).not.toBeInTheDocument();
  });

  it("confirms before switching server with a dirty profile (#299)", async () => {
    const user = setupUser();
    const onSelectServer = vi.fn();

    renderWorkspace(onSelectServer);

    await user.type(await screen.findByRole("textbox", { name: /^name$/i }), " X");
    await user.click(screen.getByTitle("Scorched Earth"));

    expect(onSelectServer).not.toHaveBeenCalled();
    expect(screen.getByText(/unsaved server profile changes/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /keep editing/i }));
    expect(onSelectServer).not.toHaveBeenCalled();

    await user.click(screen.getByTitle("Scorched Earth"));
    await user.click(screen.getByRole("button", { name: /discard and continue/i }));
    expect(onSelectServer).toHaveBeenCalledOnce();
  });

  it("confirms before leaving the Server tab with a dirty profile (#299)", async () => {
    const user = setupUser();
    renderWorkspace();

    await user.type(await screen.findByRole("textbox", { name: /^name$/i }), " X");
    await user.click(screen.getByRole("tab", { name: "INI Files" }));

    expect(screen.getByText(/unsaved server profile changes/i)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Server" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("button", { name: /keep editing/i }));
    expect(screen.getByRole("tab", { name: "Server" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("tab", { name: "INI Files" }));
    await user.click(screen.getByRole("button", { name: /discard and continue/i }));
    expect(screen.getByRole("tab", { name: "INI Files" })).toHaveAttribute("aria-selected", "true");
  });

  it("does not confirm leave after saving Server-tab profile changes (#299)", async () => {
    const user = setupUser();
    const onLeave = vi.fn();
    const onServerUpdated = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;

    renderWorkspace(vi.fn(), vi.fn(rconOk), [], {
      onRegisterLeaveGuard: (guard) => {
        leaveGuard = guard;
      },
      onServerUpdated,
    });

    await user.type(await screen.findByRole("textbox", { name: /^name$/i }), " X");
    await user.click(screen.getByRole("button", { name: /^save changes$/i }));
    await waitFor(() => {
      expect(onServerUpdated).toHaveBeenCalled();
    });

    act(() => leaveGuard?.(onLeave));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByText(/unsaved server changes/i)).not.toBeInTheDocument();
  });

  it("still confirms INI-only dirty shell leave (#299)", async () => {
    const user = setupUser();
    const onLeave = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;

    renderWorkspace(vi.fn(), vi.fn(rconOk), [], {
      onRegisterLeaveGuard: (guard) => {
        leaveGuard = guard;
      },
    });

    await user.click(screen.getByRole("tab", { name: "INI Files" }));
    const xp = await screen.findByDisplayValue("1.5");
    fireEvent.change(xp, { target: { value: "2" } });

    act(() => leaveGuard?.(onLeave));
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /unsaved changes/i })).toBeInTheDocument();
    expect(screen.getByText(/^ini modified$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save and continue/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /discard and continue/i }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("shows Cancel on the Server tab only when the profile is dirty (#299)", async () => {
    const user = setupUser();
    renderWorkspace();

    await screen.findByRole("heading", { name: "Server information" });
    expect(screen.queryByRole("button", { name: /^cancel$/i })).not.toBeInTheDocument();

    const name = screen.getByRole("textbox", { name: /^name$/i });
    await user.type(name, " X");
    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(name).toHaveValue("The Island");
    expect(screen.queryByRole("button", { name: /^cancel$/i })).not.toBeInTheDocument();
  });

  it("saves the profile from the leave confirm then continues (#299)", async () => {
    const user = setupUser();
    const onLeave = vi.fn();
    const onServerUpdated = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;

    renderWorkspace(vi.fn(), vi.fn(rconOk), [], {
      onRegisterLeaveGuard: (guard) => {
        leaveGuard = guard;
      },
      onServerUpdated,
    });

    await user.type(await screen.findByRole("textbox", { name: /^name$/i }), " X");
    act(() => leaveGuard?.(onLeave));
    await user.click(screen.getByRole("button", { name: /save and continue/i }));

    await waitFor(() => {
      expect(onServerUpdated).toHaveBeenCalled();
    });
    expect(onLeave).toHaveBeenCalledOnce();
    expect(window.api.updateServer).toHaveBeenCalled();
  });

});
