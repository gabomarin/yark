/**
 * Edit-form warnings when Cluster membership changes via the known-cluster Select (#695).
 */

export type ClusterMembershipWarning = {
  kind: "leave-sole" | "leave-multi" | "join";
  /** Short title for AppAlert. */
  title: string;
  message: string;
};

export const CLUSTER_PROFILE_IDENTITY_COPY =
  "Launch and the in-game cluster list use this profile Cluster ID. Editing Game.ini or GameUserSettings.ini does not change it.";

/**
 * @param peerCountOnInitial Other fleet profiles that currently share `initialClusterId`
 *   (exclude the server being edited). Ignored when `initialClusterId` is null or
 *   `peerCountReliable` is false.
 * @param peerCountReliable When false (incomplete fleet snapshot), skip sole/multi leave
 *   copy so we do not mis-label membership.
 */
export function describeClusterMembershipChange(input: {
  initialClusterId: string | null;
  nextClusterId: string | null;
  peerCountOnInitial: number;
  peerCountReliable?: boolean;
}): ClusterMembershipWarning[] {
  const initial = normalizeClusterId(input.initialClusterId);
  const next = normalizeClusterId(input.nextClusterId);
  if (initial === next) return [];

  const warnings: ClusterMembershipWarning[] = [];
  const peerCountReliable = input.peerCountReliable !== false;

  if (initial !== null && peerCountReliable) {
    if (input.peerCountOnInitial <= 0) {
      warnings.push({
        kind: "leave-sole",
        title: "Only server on this cluster",
        message:
          next === null
            ? `This was the only server on “${initial}”. Choosing None leaves that Cluster ID unused in YARK until another server joins it.`
            : `This was the only server on “${initial}”. Choosing another cluster leaves that Cluster ID unused in YARK until another server joins it.`,
      });
    } else {
      const peers =
        input.peerCountOnInitial === 1
          ? "1 other server still uses"
          : `${input.peerCountOnInitial} other servers still use`;
      warnings.push({
        kind: "leave-multi",
        title: "Leaves the current cluster",
        message:
          next === null
            ? `Saving None means this server leaves “${initial}”. ${peers} that ID. Renaming every member at once is tracked as #171.`
            : `Saving this change means this server leaves “${initial}”. ${peers} that ID. Renaming every member at once is tracked as #171.`,
      });
    }
  }

  if (next !== null) {
    warnings.push({
      kind: "join",
      title: initial === null ? "Joins a cluster" : "Joins another cluster",
      message: `Cluster ID and shared folder will match “${next}”. This does not copy INI from other members.`,
    });
  }

  return warnings;
}

/** Fleet list is usable for peer counts when it includes the profile being edited. */
export function isClusterPeerCountReliable(
  servers: ReadonlyArray<{ id: string }> | undefined,
  editingServerId: string,
): boolean {
  if (servers === undefined || servers.length === 0) return false;
  return servers.some((server) => server.id === editingServerId);
}

export function countClusterPeers(
  servers: ReadonlyArray<{ id: string; clusterId: string | null }>,
  clusterId: string | null,
  excludeServerId: string | undefined,
): number {
  const id = normalizeClusterId(clusterId);
  if (id === null) return 0;
  let count = 0;
  for (const server of servers) {
    if (excludeServerId !== undefined && server.id === excludeServerId) continue;
    if (normalizeClusterId(server.clusterId) === id) count += 1;
  }
  return count;
}

function normalizeClusterId(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
