import type { Dispatch, ReactElement, SetStateAction } from "react";
import { Text } from "@mantine/core";
import type { ConfigTransferSelection } from "@shared/ini/config-transfer";
import type { ConfigTransferDescribeResult } from "@shared/types";
import {
  describeMaxPlayersCard,
  formatAsaApiCopyLabel,
  formatCrashRecoveryCopyLabel,
  formatMaintenanceCopyLabel,
} from "../../copyConfigurationModel";
import { CopyConfigCategoryCard } from "./CopyConfigCategoryCard";

interface Props {
  selection: ConfigTransferSelection;
  describe: ConfigTransferDescribeResult | null;
  onChange: Dispatch<SetStateAction<ConfigTransferSelection>>;
}

/** Opt-in #640 cards: crash recovery, maintenance, AsaApi flags, max players. */
export function CopyConfigPolicyCards(props: Props): ReactElement {
  const { selection, describe, onChange } = props;
  return (
    <>
      <CopyConfigCategoryCard
        title="Crash recovery"
        description="Restart after an unexpected stop: on/off, attempts, backoff, and stable-run reset. Retry count stays on the target."
        checked={selection.crashRecovery}
        onChange={(crashRecovery) => onChange((prev) => ({ ...prev, crashRecovery }))}
      >
        <Text size="xs" c="dimmed">
          {describe !== null ? formatCrashRecoveryCopyLabel(describe.crashRecovery) : "Source crash recovery policy"}
        </Text>
      </CopyConfigCategoryCard>

      <CopyConfigCategoryCard
        title="Maintenance schedule"
        description="Scheduled restart, wipe, auto-update, and player warnings."
        checked={selection.maintenanceSchedule}
        onChange={(maintenanceSchedule) => onChange((prev) => ({ ...prev, maintenanceSchedule }))}
      >
        <Text size="xs" c="dimmed">
          {describe !== null ? formatMaintenanceCopyLabel(describe.maintenanceSchedule) : "Source maintenance schedule"}
        </Text>
      </CopyConfigCategoryCard>

      <CopyConfigCategoryCard
        title="Ark Server API"
        description="Load on Start and loader preference. Does not install API files or plugins."
        checked={selection.asaApi}
        onChange={(asaApi) => onChange((prev) => ({ ...prev, asaApi }))}
      >
        <Text size="xs" c="dimmed">
          {describe !== null
            ? formatAsaApiCopyLabel(describe.useAsaApi, describe.useAsaApiLoader)
            : "Source AsaApi flags"}
        </Text>
      </CopyConfigCategoryCard>

      <CopyConfigCategoryCard
        title="Max players"
        description="Slot limit passed as -WinLiveMaxPlayers. Empty or 0 omits the flag."
        checked={selection.maxPlayers}
        onChange={(maxPlayers) => onChange((prev) => ({ ...prev, maxPlayers }))}
      >
        <Text size="xs" c="dimmed">
          {describeMaxPlayersCard(describe)}
        </Text>
      </CopyConfigCategoryCard>
    </>
  );
}
