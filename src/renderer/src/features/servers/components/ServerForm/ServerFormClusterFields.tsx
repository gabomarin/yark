import type { ReactElement } from "react";
import type { KnownClusterOption } from "@features/clusters/knownClusterOptions";
import { ServerFormCreateClusterFields } from "./ServerFormCreateClusterFields";
import type { ClusterMembershipWarning } from "./serverFormClusterMembership";

interface Props {
  isCreate: boolean;
  knownClusters: KnownClusterOption[];
  clusterId: string;
  inputSize: "xs" | "sm";
  onSelectCreateCluster: (clusterId: string | null) => void;
  onOpenClusters?: () => void;
  membershipWarnings?: ClusterMembershipWarning[];
}

export function ServerFormClusterFields(props: Props): ReactElement {
  return (
    <ServerFormCreateClusterFields
      options={props.knownClusters}
      selectedClusterId={props.clusterId.trim().length > 0 ? props.clusterId.trim() : null}
      inputSize={props.inputSize}
      onSelectCluster={props.onSelectCreateCluster}
      onOpenClusters={props.onOpenClusters}
      membershipWarnings={props.isCreate ? undefined : props.membershipWarnings}
      variant={props.isCreate ? "create" : "edit"}
    />
  );
}
