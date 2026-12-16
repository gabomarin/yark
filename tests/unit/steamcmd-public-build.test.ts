import { describe, expect, it } from "vitest";
import { resolveDedicatedPublicBuild } from "@backend/domains/instances/official-ark-probe";
import {
  buildSteamCmdPublicBuildQueryArgs,
  parseSteamCmdPublicBuildId,
  querySteamCmdPublicBuildId,
} from "@backend/domains/updates/steamcmd-public-build";

const APP_INFO_FIXTURE = `
AppID : 2430930, change number : 42271258/42271258
"999"
{
	"depots"
	{
		"branches"
		{
			"public"
			{
				"buildid"		"111"
			}
		}
	}
}
"2430930"
{
	"depots"
	{
		"2430931"
		{
			"manifests"
			{
				"public"
				{
					"gid"		"8208885179862472208"
					"size"		"14749536509"
					"buildid"		"999"
				}
			}
		}
		"branches"
		{
			"public_test_realm"
			{
				"buildid"		"26164521"
				"timeupdated"		"1792778215"
			}
			"public"
			{
				"note"
				{
					"buildid"		"1"
				}
				"buildid"		"27425485"
				"timeupdated"		"1797380689"
			}
		}
	}
}
Unloading Steam API...OK
`;

describe("buildSteamCmdPublicBuildQueryArgs", () => {
  it("prints app info and does not install", () => {
    const args = buildSteamCmdPublicBuildQueryArgs();
    expect(args).toContain("+app_info_update");
    expect(args).toContain("+app_info_print");
    expect(args).toContain("2430930");
    expect(args).not.toContain("+app_update");
    expect(args).not.toContain("+force_install_dir");
  });
});

describe("parseSteamCmdPublicBuildId", () => {
  it("reads app 2430930 depots.branches.public and ignores other buildids", () => {
    expect(parseSteamCmdPublicBuildId(APP_INFO_FIXTURE)).toBe("27425485");
  });

  it("returns null when the public buildid is not numeric", () => {
    const output = `"2430930" { "depots" { "branches" { "public" { "buildid" "latest" } } } }`;
    expect(parseSteamCmdPublicBuildId(output)).toBeNull();
  });

  it("returns null when branches are missing", () => {
    expect(parseSteamCmdPublicBuildId(`"public" { "gid" "1" }`)).toBeNull();
  });
});

describe("querySteamCmdPublicBuildId", () => {
  it("returns a build label from SteamCMD stdout", async () => {
    const result = await querySteamCmdPublicBuildId("steamcmd.exe", async (_file, args) => {
      expect(args).toEqual(buildSteamCmdPublicBuildQueryArgs());
      return { stdout: APP_INFO_FIXTURE, stderr: "" };
    });
    expect(result).toBe("build 27425485");
  });

  it("parses stdout from a non-zero SteamCMD exit", async () => {
    const result = await querySteamCmdPublicBuildId("steamcmd.exe", async () => {
      const error = new Error("steamcmd exit 7");
      Object.assign(error, { stdout: APP_INFO_FIXTURE, stderr: "" });
      throw error;
    });
    expect(result).toBe("build 27425485");
  });
});

describe("resolveDedicatedPublicBuild", () => {
  it("uses the SteamCMD build when the query succeeds", async () => {
    const result = await resolveDedicatedPublicBuild({
      querySteamCmd: async () => "build 27425485",
      queryHttp: async () => "build 27369476",
    });
    expect(result).toBe("build 27425485");
  });

  it("uses the HTTP mirror when SteamCMD is busy or missing", async () => {
    const result = await resolveDedicatedPublicBuild({
      querySteamCmd: async () => null,
      queryHttp: async () => "build 27369476",
    });
    expect(result).toBe("build 27369476");
  });

  it("uses the HTTP mirror when the SteamCMD query throws", async () => {
    const result = await resolveDedicatedPublicBuild({
      querySteamCmd: async () => {
        throw new Error("timed out");
      },
      queryHttp: async () => "build 27369476",
    });
    expect(result).toBe("build 27369476");
  });
});
