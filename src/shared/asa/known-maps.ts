/**
 * Official ASA maps: launch token + operator-facing label.
 * E2E (`scripts/e2e-official-maps.cjs`) parses this file so the catalog stays single-source.
 */
export const KNOWN_MAP_OPTIONS = [
  { id: "TheIsland_WP", label: "The Island" },
  { id: "ScorchedEarth_WP", label: "Scorched Earth" },
  { id: "TheCenter_WP", label: "The Center" },
  { id: "Aberration_WP", label: "Aberration" },
  { id: "Extinction_WP", label: "Extinction" },
  { id: "Ragnarok_WP", label: "Ragnarok" },
  { id: "Astraeos_WP", label: "Astraeos" },
  { id: "Genesis_WP", label: "Genesis" },
  { id: "LostColony_WP", label: "Lost Colony" },
  { id: "Valguero_WP", label: "Valguero" },
  { id: "Dragontopia_WP", label: "Dragontopia" },
] as const;

export type OfficialMapToken = (typeof KNOWN_MAP_OPTIONS)[number]["id"];

/**
 * Launch tokens in the same order as `KNOWN_MAP_OPTIONS`.
 * Non-empty tuple so `KNOWN_MAPS[0]` stays a defined default map.
 */
export const KNOWN_MAPS = KNOWN_MAP_OPTIONS.map((entry) => entry.id) as unknown as readonly [
  OfficialMapToken,
  ...OfficialMapToken[],
];
