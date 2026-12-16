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
  "ARK uses this Cluster ID when the server starts. Editing Game.ini or GameUserSettings.ini does not change it.";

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
            ? `This is the only server on “${initial}”. None removes it from that cluster.`
            : `This is the only server on “${initial}”. It will leave that cluster.`,
      });
    } else {
      const others =
        input.peerCountOnInitial === 1 ? "The other server keeps" : "The other servers keep";
      warnings.push({
        kind: "leave-multi",
        title: "Leaves this cluster",
        message: `This server will leave “${initial}”. ${others} that Cluster ID.`,
      });
    }
  }

  if (next !== null) {
    warnings.push({
      kind: "join",
      title: initial === null ? "Joins this cluster" : "Joins another cluster",
      message: `This server will use the Cluster ID and shared folder for “${next}”. Settings on the other maps stay as they are.`,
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
