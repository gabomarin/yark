import { describe, expect, it } from "vitest";
import {
  countClusterPeers,
  describeClusterMembershipChange,
  isClusterPeerCountReliable,
} from "./serverFormClusterMembership";

describe("describeClusterMembershipChange (#695)", () => {
  it("is quiet when membership is unchanged", () => {
    expect(
      describeClusterMembershipChange({
        initialClusterId: "alpha",
        nextClusterId: "alpha",
        peerCountOnInitial: 2,
      }),
    ).toEqual([]);
  });

  it("warns when the sole member leaves for None", () => {
    const warnings = describeClusterMembershipChange({
      initialClusterId: "alpha",
      nextClusterId: null,
      peerCountOnInitial: 0,
    });
    expect(warnings.map((row) => row.kind)).toEqual(["leave-sole"]);
    expect(warnings[0]?.message).toMatch(/only server/i);
    expect(warnings[0]?.message).toMatch(/None/i);
  });

  it("warns when the sole member switches to another cluster", () => {
    const warnings = describeClusterMembershipChange({
      initialClusterId: "alpha",
      nextClusterId: "beta",
      peerCountOnInitial: 0,
    });
    expect(warnings.map((row) => row.kind)).toEqual(["leave-sole", "join"]);
    expect(warnings[0]?.message).toMatch(/leave that cluster/i);
    expect(warnings[1]?.message).toMatch(/beta/);
  });

  it("warns when a multi-member leaves for another cluster", () => {
    const warnings = describeClusterMembershipChange({
      initialClusterId: "alpha",
      nextClusterId: "beta",
      peerCountOnInitial: 2,
    });
    expect(warnings.map((row) => row.kind)).toEqual(["leave-multi", "join"]);
    expect(warnings[0]?.message).toMatch(/will leave/i);
    expect(warnings[0]?.message).toMatch(/other servers keep/i);
    expect(warnings[0]?.message).not.toMatch(/#\d+/);
  });

  it("notes join when leaving None for a cluster", () => {
    const warnings = describeClusterMembershipChange({
      initialClusterId: null,
      nextClusterId: "alpha",
      peerCountOnInitial: 0,
    });
    expect(warnings.map((row) => row.kind)).toEqual(["join"]);
    expect(warnings[0]?.title).toMatch(/joins this cluster/i);
  });

  it("skips sole/multi leave copy when peer counts are unreliable", () => {
    const warnings = describeClusterMembershipChange({
      initialClusterId: "alpha",
      nextClusterId: "beta",
      peerCountOnInitial: 0,
      peerCountReliable: false,
    });
    expect(warnings.map((row) => row.kind)).toEqual(["join"]);
  });
});

describe("countClusterPeers", () => {
  it("counts other profiles on the same Cluster ID", () => {
    const fleet = [
      { id: "a", clusterId: "alpha" },
      { id: "b", clusterId: "alpha" },
      { id: "c", clusterId: "beta" },
      { id: "d", clusterId: null },
    ];
    expect(countClusterPeers(fleet, "alpha", "a")).toBe(1);
    expect(countClusterPeers(fleet, "alpha", undefined)).toBe(2);
    expect(countClusterPeers(fleet, null, "a")).toBe(0);
  });
});

describe("isClusterPeerCountReliable", () => {
  it("requires the edited profile to appear in the fleet snapshot", () => {
    expect(isClusterPeerCountReliable(undefined, "a")).toBe(false);
    expect(isClusterPeerCountReliable([], "a")).toBe(false);
    expect(isClusterPeerCountReliable([{ id: "b" }], "a")).toBe(false);
    expect(isClusterPeerCountReliable([{ id: "a" }, { id: "b" }], "a")).toBe(true);
  });
});
