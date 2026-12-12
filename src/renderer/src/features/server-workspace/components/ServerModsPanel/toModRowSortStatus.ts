import type { DataTableSortStatus } from "mantine-datatable";
import type { ModRow, ModRowSortAccessor, ModRowSortStatus } from "./serverModsModel";

/** Map DataTable sort status onto ModRow sort accessors (name / downloads / updated). */
export function toModRowSortStatus(status: DataTableSortStatus<ModRow>): ModRowSortStatus | null {
  const accessor = String(status.columnAccessor);
  if (accessor !== "name" && accessor !== "downloadCount" && accessor !== "updatedAt") {
    return null;
  }
  return {
    columnAccessor: accessor as ModRowSortAccessor,
    direction: status.direction,
  };
}
