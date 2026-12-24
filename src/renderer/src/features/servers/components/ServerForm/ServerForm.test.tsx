import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AppProviders } from "@app/AppProviders";
import type { IpcResult } from "@shared/ipc";
import type { ImportInstallProbe, ServerInstallationInfo, ServerProfile } from "@shared/types";
import { ServerForm } from "./ServerForm";

function profile(partial: Partial<ServerProfile> & Pick<ServerProfile, "id" | "name">): ServerProfile {
  return {
    map: "TheIsland_WP",
    installDir: "C:\\ark\\a",
    sessionName: partial.name,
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
    disabledMods: [],
    modMetadataCache: {},

    autoStart: false,

    useAsaApi: false,
    useAsaApiLoader: false,
    enabled: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

function probeResult(installDir: string, health: ServerInstallationInfo["health"]): ImportInstallProbe {
  return {
    installDir,
    installation: {
      serverId: "probe",
      installed: health === "ready",
      health,
      reasonCodes: [],
      guidance: "",
      build: null,
      steamBuild: null,
      arkVersion: null,
      version: null,
      binaryPath: "C:\\ark\\New\\ShooterGame\\Binaries\\Win64\\ArkAscendedServer.exe",
      checkedAt: "2026-01-01T00:00:00.000Z",
    },
    suggestions: {
      name: "New",
      sessionName: "New",
      maxPlayers: 70,
      map: "TheIsland_WP",
      mapModId: null,
      gamePort: 7777,
      queryPort: 27015,
      rconPort: 27020,
      adminPassword: "admin",
      serverPassword: null,
      mods: [],
    },
    canContinue: false,
    nestedSubfolder: false,
    suggestedInstallDir: null,
    alreadyManagedBy: null,
  };
}

function stubCreatePathProbes(): {
  resolve: (dir: string, health: ServerInstallationInfo["health"]) => void;
} {
  const pending = new Map<string, Array<(value: IpcResult<ImportInstallProbe>) => void>>();
  window.api = {
    ...(window.api ?? {}),
    probeImportInstall: vi.fn((dir: string) => {
      return new Promise<IpcResult<ImportInstallProbe>>((resolve) => {
        const list = pending.get(dir) ?? [];
        list.push(resolve);
        pending.set(dir, list);
      });
    }),
  } as typeof window.api;
  return {
    resolve: (dir, health) => {
      const list = pending.get(dir) ?? [];
      pending.set(dir, []);
      for (const resolve of list) {
        resolve({ ok: true, data: probeResult(dir, health) });
      }
    },
  };
}

describe("ServerForm", () => {
  it("renders the main fields", () => {
    render(
      <AppProviders>
        <ServerForm initial={null} onCancel={vi.fn()} onSaved={vi.fn()} />
      </AppProviders>,
    );

    expect(screen.getAllByLabelText(/name/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/^map$/i)).toBeInTheDocument();
    expect(screen.getByText(/new server/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^create server$/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/name required/i)).toBeInTheDocument();
    expect(screen.getByText(/untitled profile/i)).toBeInTheDocument();
    expect(screen.getByText(/the island · 7777\/27015\/27020/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^browse$/i })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /base folder/i })).toHaveAttribute("aria-readonly", "true");
  });

  it("enables Create server after a vacant install-path probe", async () => {
    const user = userEvent.setup();
    const probes = stubCreatePathProbes();
    const vacant = "C:\\ark\\Alpha";

    render(
      <AppProviders>
        <ServerForm initial={null} defaultBaseFolder={"C:\\ark"} onCancel={vi.fn()} onSaved={vi.fn()} />
      </AppProviders>,
    );

    await user.type(screen.getByRole("textbox", { name: /^name$/i }), "Alpha");
    await waitFor(() => {
      expect(window.api.probeImportInstall).toHaveBeenCalledWith(vacant);
    });
    probes.resolve(vacant, "empty");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^create server$/i })).toBeEnabled();
    });
  });

  it("drops a stale disk warning when the create path changes", async () => {
    const user = userEvent.setup();
    const probes = stubCreatePathProbes();
    const occupied = "C:\\ark\\Alpha";
    const vacant = "C:\\ark\\Beta";

    render(
      <AppProviders>
        <ServerForm initial={null} defaultBaseFolder={"C:\\ark"} onCancel={vi.fn()} onSaved={vi.fn()} />
      </AppProviders>,
    );

    const name = screen.getByRole("textbox", { name: /^name$/i });
    await user.type(name, "Alpha");
    await waitFor(() => {
      expect(window.api.probeImportInstall).toHaveBeenCalledWith(occupied);
    });
    probes.resolve(occupied, "ready");
    expect(await screen.findByText(/install folder is not empty/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^create server$/i })).toBeDisabled();

    await user.clear(name);
    await user.type(name, "Beta");
    await waitFor(() => {
      expect(window.api.probeImportInstall).toHaveBeenCalledWith(vacant);
    });
    await waitFor(() => {
      expect(screen.queryByText(/install folder is not empty/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^create server$/i })).toBeEnabled();
    });
  });

  it("does not confirm leave after a successful save resets the dirty baseline (#299)", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    const onSaved = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;
    window.api = {
      ...(window.api ?? {}),
      updateServer: vi.fn(async () => ({
        ok: true as const,
        data: profile({ id: "srv-a", name: "The Island X" }),
      })),
    } as typeof window.api;

    render(
      <AppProviders>
        <ServerForm
          initial={profile({ id: "srv-a", name: "The Island" })}
          onRegisterLeaveGuard={(guard) => {
            leaveGuard = guard;
          }}
          onCancel={vi.fn()}
          onSaved={onSaved}
        />
      </AppProviders>,
    );

    await user.type(screen.getByRole("textbox", { name: /^name$/i }), " X");
    await user.click(screen.getByRole("button", { name: /^save changes$/i }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledOnce();
    });

    act(() => leaveGuard?.(onLeave));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByText(/unsaved server changes/i)).not.toBeInTheDocument();
  });

  it.each([
    ["Admin password must be at least 4 characters", /admin password must be at least 4 characters/i],
    ["", /could not save the server/i],
  ])("shows the save error text in the alert (error %j) (#757)", async (error, expected) => {
    const user = userEvent.setup();
    window.api = {
      ...(window.api ?? {}),
      updateServer: vi.fn(async () => ({ ok: false as const, error })),
    } as typeof window.api;

    render(
      <AppProviders>
        <ServerForm initial={profile({ id: "srv-a", name: "The Island" })} onCancel={vi.fn()} onSaved={vi.fn()} />
      </AppProviders>,
    );

    await user.type(screen.getByRole("textbox", { name: /^name$/i }), " X");
    await user.click(screen.getByRole("button", { name: /^save changes$/i }));

    expect((await screen.findByText(expected)).closest("[role='alert']")).not.toBeNull();
  });

  it("confirms before shell navigation discards a dirty create form (#292)", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    let leaveGuard: ((action: () => void) => void) | null = null;

    render(
      <AppProviders>
        <ServerForm
          initial={null}
          onRegisterLeaveGuard={(guard) => {
            leaveGuard = guard;
          }}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    await user.type(screen.getByRole("textbox", { name: /^name$/i }), "The Island");
    expect(leaveGuard).not.toBeNull();

    act(() => leaveGuard?.(onLeave));

    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getByText(/unsaved server changes/i)).toBeInTheDocument();
    expect(screen.getByText(/unsaved server profile changes/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save and continue/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /discard and continue/i }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("joins an existing cluster from the create picker (#178)", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <ServerForm
          initial={null}
          servers={[
            profile({
              id: "srv-a",
              name: "The Island",
              clusterId: "alpha",
              clusterDir: "C:\\ark_servers\\cluster\\alpha",
            }),
          ]}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByRole("combobox", { name: /^cluster$/i })).toHaveValue("None");
    expect(screen.queryByLabelText(/^cluster id$/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: /^cluster$/i }));
    await user.click(await screen.findByRole("option", { name: /alpha · via the island/i }));

    expect(screen.getByLabelText(/^cluster id$/i)).toHaveValue("alpha");
    expect(screen.getByText("C:\\ark_servers\\cluster\\alpha")).toBeInTheDocument();
  });

  it("preselects a single extra cluster from setup", () => {
    render(
      <AppProviders>
        <ServerForm
          initial={null}
          extraClusterOptions={[
            {
              clusterId: "ember",
              clusterDir: "D:\\ASA\\Clusters\\Ember",
              label: "ember · from setup",
            },
          ]}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByRole("combobox", { name: /^cluster$/i })).toHaveValue("ember · from setup");
    expect(screen.getByLabelText(/^cluster id$/i)).toHaveValue("ember");
    expect(screen.getByText("D:\\ASA\\Clusters\\Ember")).toBeInTheDocument();
  });

  it("shows create-a-cluster-first when no clusters exist (#178)", async () => {
    const user = userEvent.setup();
    const onOpenClusters = vi.fn();

    render(
      <AppProviders>
        <ServerForm
          initial={null}
          servers={[profile({ id: "solo", name: "Solo" })]}
          onOpenClusters={onOpenClusters}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByRole("combobox", { name: /^cluster$/i })).toHaveValue("None");
    expect(screen.queryByLabelText(/^cluster id$/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /create a cluster first/i }));
    expect(onOpenClusters).toHaveBeenCalledOnce();
  });

  it("uses the known-cluster Select on edit with profile identity copy (#695)", () => {
    render(
      <AppProviders>
        <ServerForm
          initial={profile({
            id: "srv-a",
            name: "The Island",
            clusterId: "alpha",
            clusterDir: "C:\\ark_servers\\cluster\\alpha",
          })}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByRole("combobox", { name: /^cluster$/i })).toBeInTheDocument();
    expect(screen.getByText(/ARK uses this Cluster ID when the server starts/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^cluster id$/i)).toHaveValue("alpha");
    expect(screen.getByText("C:\\ark_servers\\cluster\\alpha")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^browse$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save changes$/i })).toBeInTheDocument();
    expect(screen.getByText(/the island · 7777\/27015\/27020/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/game port/i)).toBeInTheDocument();
  });

  it("warns when the sole cluster member selects None (#695)", async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <ServerForm
          initial={profile({
            id: "srv-a",
            name: "The Island",
            clusterId: "alpha",
            clusterDir: "C:\\ark_servers\\cluster\\alpha",
          })}
          servers={[
            profile({
              id: "srv-a",
              name: "The Island",
              clusterId: "alpha",
              clusterDir: "C:\\ark_servers\\cluster\\alpha",
            }),
          ]}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    await user.click(screen.getByRole("combobox", { name: /^cluster$/i }));
    await user.click(await screen.findByRole("option", { name: /^none$/i }));
    expect(screen.getByText(/only server on this cluster/i)).toBeInTheDocument();
    expect(screen.getByText(/only server on “alpha”/i)).toBeInTheDocument();
  });

  it("warns when leaving a multi-member cluster for another (#695)", async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <ServerForm
          initial={profile({
            id: "srv-a",
            name: "The Island",
            clusterId: "alpha",
            clusterDir: "C:\\ark_servers\\cluster\\alpha",
          })}
          servers={[
            profile({
              id: "srv-a",
              name: "The Island",
              clusterId: "alpha",
              clusterDir: "C:\\ark_servers\\cluster\\alpha",
            }),
            profile({
              id: "srv-b",
              name: "Scorched",
              clusterId: "alpha",
              clusterDir: "C:\\ark_servers\\cluster\\alpha",
              gamePort: 7779,
              queryPort: 27017,
              rconPort: 27022,
            }),
            profile({
              id: "srv-c",
              name: "Beta Island",
              clusterId: "beta",
              clusterDir: "C:\\ark_servers\\cluster\\beta",
              gamePort: 7781,
              queryPort: 27019,
              rconPort: 27024,
            }),
          ]}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    await user.click(screen.getByRole("combobox", { name: /^cluster$/i }));
    await user.click(await screen.findByRole("option", { name: /beta · via beta island/i }));
    expect(screen.getByText(/leaves this cluster/i)).toBeInTheDocument();
    expect(screen.getByText(/other server keeps/i)).toBeInTheDocument();
    expect(screen.getByText(/joins another cluster/i)).toBeInTheDocument();
  });

  it("suggests non-conflicting ports against the fleet (#55)", () => {
    render(
      <AppProviders>
        <ServerForm
          initial={null}
          servers={[
            profile({
              id: "srv-a",
              name: "The Island",
              gamePort: 7777,
              queryPort: 27015,
              rconPort: 27020,
            }),
          ]}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByLabelText(/game port/i)).toHaveValue("7787");
    expect(screen.getByLabelText(/query port/i)).toHaveValue("27025");
    expect(screen.getByLabelText(/rcon port/i)).toHaveValue("27030");
    expect(screen.getByText(/suggested to avoid other yark servers/i)).toBeInTheDocument();
    expect(screen.queryByText(/port conflicts/i)).not.toBeInTheDocument();
  });

  it("keeps the create port suggestion hint after a manual port edit (#55)", async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <ServerForm
          initial={null}
          servers={[
            profile({
              id: "srv-a",
              name: "The Island",
              gamePort: 7777,
              queryPort: 27015,
              rconPort: 27020,
            }),
          ]}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    const gamePort = screen.getByLabelText(/game port/i);
    await user.clear(gamePort);
    await user.type(gamePort, "9000");
    expect(gamePort).toHaveValue("9000");
    expect(screen.getByText(/suggested to avoid other yark servers/i)).toBeInTheDocument();
  });

  it("does not show Mods or Extra arguments on create/edit (#93)", () => {
    render(
      <AppProviders>
        <ServerForm initial={null} onCancel={vi.fn()} onSaved={vi.fn()} />
      </AppProviders>,
    );

    expect(screen.queryByLabelText(/^mods$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/extra arguments/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /browse asa catalog/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("server-form-launch-summary")).not.toBeInTheDocument();
  });

  it("shows Cancel on the embedded tab only when dirty and reverts (#299)", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <ServerForm
          initial={profile({ id: "srv-a", name: "The Island" })}
          variant="embedded"
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.queryByRole("button", { name: /^cancel$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save changes$/i })).toBeDisabled();
    const name = screen.getByRole("textbox", { name: /^name$/i });
    await user.type(name, " X");
    expect(screen.getByRole("button", { name: /^save changes$/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(name).toHaveValue("The Island");
    expect(screen.queryByRole("button", { name: /^cancel$/i })).not.toBeInTheDocument();
  });

  it("uses the same grid in the embedded workspace tab (#292)", () => {
    render(
      <AppProviders>
        <ServerForm
          initial={profile({ id: "srv-a", name: "The Island" })}
          variant="embedded"
          onOpenConfigurationAssistant={vi.fn()}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByText(/^server information$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /configuration wizard/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save changes$/i })).toBeDisabled();
    expect(screen.getByLabelText(/game port/i)).toBeInTheDocument();
    expect(screen.getByText(/the island · 7777\/27015\/27020/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/auto-start with yark/i)).toBeInTheDocument();
  });

  it("shows Search Maps on create (#295)", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <ServerForm initial={null} onCancel={vi.fn()} onSaved={vi.fn()} />
      </AppProviders>,
    );

    await user.click(screen.getByRole("combobox", { name: /^map$/i }));
    expect(screen.getByRole("button", { name: /search maps/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^custom/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/custom map name/i)).not.toBeInTheDocument();
  });

  it("allows Custom map launch token (#65 / #191)", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <ServerForm
          initial={profile({
            id: "srv-svart",
            name: "Svart",
            map: "Svartalfheim_WP",
            mapSaveFolder: "Svartalfheim",
          })}
          onCancel={vi.fn()}
          onSaved={vi.fn()}
        />
      </AppProviders>,
    );

    expect(screen.getByRole("combobox", { name: /^map$/i })).toHaveTextContent(/Svartalfheim_WP/);
    expect(screen.getByRole("combobox", { name: /^map$/i })).toHaveTextContent(/Custom/);
    expect(screen.getByLabelText(/custom map name/i)).toHaveValue("Svartalfheim_WP");
    expect(screen.getByLabelText(/world save folder/i)).toHaveValue("Svartalfheim");

    await user.clear(screen.getByLabelText(/custom map name/i));
    await user.type(screen.getByLabelText(/custom map name/i), "Amissa_WP");
    expect(screen.getByLabelText(/custom map name/i)).toHaveValue("Amissa_WP");
    expect(screen.getByLabelText(/world save folder/i)).toHaveValue("");
  });

  it("lists enabled Map mods in a visual Map popover (#192 / #460)", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    window.api = {
      ...(window.api ?? {}),
      updateServer: vi.fn(async (_id, input) => ({
        ok: true as const,
        data: profile({ ...input, id: "srv-svart" }),
      })),
    } as typeof window.api;

    render(
      <AppProviders>
        <ServerForm
          initial={profile({
            id: "srv-svart",
            name: "Svart",
            map: "TheIsland_WP",
            mods: ["962796"],
            disabledMods: [],
            modMetadataCache: {
              "962796": {
                id: "962796",
                name: "Svartalfheim Premium",
                summary: "Map pack",
                description: "Map Name: Svartalfheim_WP",
                thumbnailUrl: null,
                authors: ["Author"],
                downloadCount: 1,
                dateModified: "2026-01-01T00:00:00.000Z",
                curseforgeUrl: "https://www.curseforge.com/ark-survival-ascended/mods/svartalfheim-premium",
                slug: "svartalfheim-premium",
                categories: ["Maps"],
              },
            },
          })}
          onCancel={vi.fn()}
          onSaved={onSaved}
        />
      </AppProviders>,
    );

    await user.click(screen.getByRole("combobox", { name: /^map$/i }));
    expect(await screen.findByText("Mod Maps")).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /^Svartalfheim Premium$/i }));
    await user.click(screen.getByRole("button", { name: /^save changes$/i }));
    await waitFor(() => {
      expect(window.api.updateServer).toHaveBeenCalledWith(
        "srv-svart",
        expect.objectContaining({
          map: "Svartalfheim_WP",
          mapModId: "962796",
        }),
      );
    });
  });
});
