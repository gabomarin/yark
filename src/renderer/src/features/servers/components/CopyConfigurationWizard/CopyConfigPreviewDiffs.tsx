import type { ReactElement } from "react";
import { Stack, Text } from "@mantine/core";
import type { ConfigTransferPreview } from "@shared/types";
import {
  formatAsaApiCopyLabel,
  formatCrashRecoveryCopyLabel,
  formatMaintenanceCopyLabel,
  formatMaxPlayersCopyLabel,
} from "../../copyConfigurationModel";

export function CopyConfigPreviewDiffs(props: { preview: ConfigTransferPreview }): ReactElement {
  const diff: ConfigTransferPreview["profileDiff"] = props.preview.profileDiff;
  return (
    <Stack gap={4}>
      {diff.mods !== null && (
        <Text size="sm">
          Mods: {diff.mods.before.length} → {diff.mods.after.length}
        </Text>
      )}
      {diff.extraArgs !== null && (
        <Text size="sm">
          Extra args: {diff.extraArgs.before.length} → {diff.extraArgs.after.length}
        </Text>
      )}
      {diff.structuredLaunchArgs !== null && (
        <Text size="sm">
          Structured launch: {diff.structuredLaunchArgs.before.length} → {diff.structuredLaunchArgs.after.length}
        </Text>
      )}
      {diff.backupPolicy !== null && <Text size="sm">Backup schedule will be updated.</Text>}
      {diff.crashRecovery !== null && (
        <Text size="sm">
          Crash recovery: {formatCrashRecoveryCopyLabel(diff.crashRecovery.before)} →{" "}
          {formatCrashRecoveryCopyLabel(diff.crashRecovery.after)}
        </Text>
      )}
      {diff.maintenanceSchedule !== null && (
        <Text size="sm">
          Maintenance: {formatMaintenanceCopyLabel(diff.maintenanceSchedule.before)} →{" "}
          {formatMaintenanceCopyLabel(diff.maintenanceSchedule.after)}
        </Text>
      )}
      {diff.asaApi !== null && (
        <Text size="sm">
          Ark Server API: {formatAsaApiCopyLabel(diff.asaApi.before.useAsaApi, diff.asaApi.before.useAsaApiLoader)} →{" "}
          {formatAsaApiCopyLabel(diff.asaApi.after.useAsaApi, diff.asaApi.after.useAsaApiLoader)}
        </Text>
      )}
      {diff.maxPlayers !== null && (
        <Text size="sm">
          Max players: {formatMaxPlayersCopyLabel(diff.maxPlayers.before)} →{" "}
          {formatMaxPlayersCopyLabel(diff.maxPlayers.after)}
        </Text>
      )}
      {diff.passwords !== null && (
        <Text size="sm" style={{ color: "var(--app-color-fossil)" }}>
          Passwords will be copied (hidden here).
        </Text>
      )}
    </Stack>
  );
}
