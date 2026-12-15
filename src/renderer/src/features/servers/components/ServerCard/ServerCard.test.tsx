import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "@app/AppProviders";
import type { ComponentProps } from "react";
import { ServerCard } from "./ServerCard";
import { SERVER_CARD_SELECTOR } from "./serverCardTestIds";

afterEach(cleanup);

const profile = {
  id: "srv-1",
  name: "The Island",
  map: "TheIsland_WP",
  installDir: "C:/ARK/TheIsland",
  sessionName: "The Island Cluster",
  maxPlayers: 70,
  gamePort: 7777,
  queryPort: 27015,
  rconPort: 27020,
  serverPassword: null,
  adminPassword: "admin",
  clusterId: null,
  clusterDir: null,
  extraArgs: [],
  mods: [],
  enabled: true,
  autoStart: false,
  useAsaApi: false,
  useAsaApiLoader: false,
  createdAt: "2026-07-23T00:00:00.000Z",
  updatedAt: "2026-07-23T00:00:00.000Z",
};

const installed = {
  serverId: profile.id,
  installed: true,
  health: "ready" as const,
  reasonCodes: ["ready"],
  guidance: "Installation looks ready to start.",
  build: null,
  steamBuild: null,
  arkVersion: null,
  version: null,
  binaryPath: "C:/ARK/TheIsland/ShooterGame/Binaries/Win64/ArkAscendedServer.exe",
  checkedAt: "2026-07-23T00:00:00.000Z",
};

const running = {
  serverId: profile.id,
  status: "running" as const,
  processLive: true,
  pid: 1234,
  startedAt: "2026-07-23T00:00:00.000Z",
  lastError: null,
};

type CardProps = ComponentProps<typeof ServerCard>;

function renderCard(overrides: Partial<CardProps> = {}): {
  onStart: ReturnType<typeof vi.fn>;
  onStop: ReturnType<typeof vi.fn>;
  onClone: ReturnType<typeof vi.fn>;
  onDelete: ReturnType<typeof vi.fn>;
  onInstallFiles: ReturnType<typeof vi.fn>;
  onOpenWorkspace: ReturnType<typeof vi.fn>;
  onReviewError: ReturnType<typeof vi.fn>;
  onToggleEnabled: ReturnType<typeof vi.fn>;
} {
  const onStart = vi.fn();
  const onStop = vi.fn();
  const onClone = vi.fn();
  const onDelete = vi.fn();
  const onInstallFiles = vi.fn();
  const onOpenWorkspace = vi.fn();
  const onReviewError = vi.fn();
  const onToggleEnabled = vi.fn();

  render(
    <AppProviders>
      <ServerCard
        server={profile}
        runtime={null}
        installation={installed}
        officialSteamBuild={null}
        onStart={onStart}
        onStop={onStop}
        onKill={vi.fn()}
        onRestart={vi.fn()}
        onOpenWorkspace={onOpenWorkspace}
        onOpenLogs={vi.fn()}
        onReviewError={onReviewError}
        onOpenFolder={vi.fn()}
        onInstallFiles={onInstallFiles}
        onUpdateNow={vi.fn()}
        onVerifyFiles={vi.fn()}
        onCheckUpdates={vi.fn()}
        onClone={onClone}
        onCopyConfiguration={vi.fn()}
        onDelete={onDelete}
        onToggleEnabled={onToggleEnabled}
        {...overrides}
      />
    </AppProviders>,
  );

  return { onStart, onStop, onClone, onDelete, onInstallFiles, onOpenWorkspace, onReviewError, onToggleEnabled };
}

describe("ServerCard", () => {
  it("uses Start as the primary action for an installed stopped server", async () => {
    const user = userEvent.setup();
    const { onStart, onOpenWorkspace } = renderCard();

    await user.click(screen.getByRole("button", { name: /^Start server$/i }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(document.querySelector(SERVER_CARD_SELECTOR)).toHaveAttribute("data-tone", "stopped");

    await user.click(screen.getByRole("button", { name: /Open settings for The Island/i }));
    expect(onOpenWorkspace).toHaveBeenCalledTimes(1);
  });

  it("uses Stop for a running server and keeps secondary actions in the menu", async () => {
    const user = userEvent.setup();
    const { onStop } = renderCard({ runtime: running });

    await user.click(screen.getByRole("button", { name: /^Stop server$/i }));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /^Start server$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "More options" }));
    expect(await screen.findByRole("menuitem", { name: "Stop safely" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Restart" })).toBeInTheDocument();
  });

  it("uses Install when server files are missing", async () => {
    const user = userEvent.setup();
    const { onInstallFiles } = renderCard({
      installation: {
        ...installed,
        installed: false,
        health: "missing",
        reasonCodes: ["path_missing"],
        guidance: "Create the folder or correct the install path, then install server files.",
      },
    });

    const install = screen.getByRole("button", { name: /Install server files/i });
    expect(install).toHaveAttribute("data-files-action", "install");
    await user.click(install);
    expect(onInstallFiles).toHaveBeenCalledTimes(1);
  });

  it("hides Install for suspicious installs in the files slot and kebab menu", async () => {
    const user = userEvent.setup();
    const { onInstallFiles } = renderCard({
      installation: {
        ...installed,
        installed: false,
        health: "suspicious",
        reasonCodes: ["foreign_contents"],
        guidance: "Point the profile at a real ASA server install.",
      },
    });

    expect(screen.queryByRole("button", { name: /Install server files/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More options" }));
    expect(screen.queryByRole("menuitem", { name: "Install files" })).not.toBeInTheDocument();
    expect(onInstallFiles).not.toHaveBeenCalled();
  });

  it("shows Closed by user as a warning notice when the console was closed while running", async () => {
    const user = userEvent.setup();
    const { onReviewError } = renderCard({
      runtime: {
        serverId: profile.id,
        status: "stopped",
        processLive: false,
        pid: null,
        startedAt: null,
        lastError: "Closed by user",
      },
    });

    expect(document.querySelector(SERVER_CARD_SELECTOR)).toHaveAttribute("data-tone", "attention");
    const notice = screen.getByRole("button", { name: /Review notice – open runtime logs/i });
    expect(notice).toHaveTextContent("Closed by user");
    await user.click(notice);
    expect(onReviewError).toHaveBeenCalledTimes(1);
  });

  it("exposes Clone and Delete from the kebab when the server is stopped", async () => {
    const user = userEvent.setup();
    const { onClone, onDelete } = renderCard();

    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(await screen.findByRole("menuitem", { name: "Clone" }));
    expect(onClone).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete server" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("blocks Delete from the kebab while the server is running", async () => {
    const user = userEvent.setup();
    const { onDelete } = renderCard({ runtime: running });

    await user.click(screen.getByRole("button", { name: "More options" }));
    const deleteItem = await screen.findByRole("menuitem", { name: "Delete (stop the server first)" });
    expect(deleteItem).toHaveAttribute("data-disabled", "true");
    await user.click(deleteItem);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("shows an inactive badge and enable action for a disabled profile", async () => {
    const user = userEvent.setup();
    const { onToggleEnabled } = renderCard({ server: { ...profile, enabled: false } });

    expect(screen.getByText("Inactive")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Enable server$/i }));
    expect(onToggleEnabled).toHaveBeenCalledTimes(1);
  });

  it("opens the workspace from a card click, but not from the Start control", async () => {
    const user = userEvent.setup();
    const { onStart, onOpenWorkspace } = renderCard();

    await user.click(screen.getByRole("button", { name: /^Start server$/i }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onOpenWorkspace).not.toHaveBeenCalled();

    const card = document.querySelector(SERVER_CARD_SELECTOR);
    expect(card).not.toBeNull();
    await user.click(card!);
    expect(onOpenWorkspace).toHaveBeenCalledTimes(1);
  });

  it("locks Start while a Downloads job is queued for the server", () => {
    renderCard({
      steamCmdQueued: true,
      steamCmdQueueLabel: "Queued · Verify integrity",
      steamCmdBusy: false,
    });

    expect(screen.getByText("Queued · Verify integrity")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Start server$/i })).toBeDisabled();
  });
});
