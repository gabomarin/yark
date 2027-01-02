/** Discord permission bit for View Channel. */
const DISCORD_VIEW_CHANNEL = 1n << 10n;
/** Discord permission bit for Administrator. */
const DISCORD_ADMINISTRATOR = 1n << 3n;

export interface DiscordPermissionOverwrite {
  id: string;
  type: number;
  allow: string;
  deny: string;
}

export interface DiscordRolePermissions {
  id: string;
  permissions: string;
}

function parseBits(value: string): bigint {
  try {
    return BigInt(value);
  } catch {
    return 0n;
  }
}

/**
 * True when `@everyone` can view the channel after guild permissions and the
 * channel overwrite for the everyone role. Fail closed if the everyone role is missing.
 */
export function everyoneCanViewDiscordChannel(input: {
  guildId: string;
  roles: readonly DiscordRolePermissions[];
  overwrites: readonly DiscordPermissionOverwrite[];
}): boolean {
  const everyone = input.roles.find((role) => role.id === input.guildId);
  if (everyone === undefined) return true;
  let permissions = parseBits(everyone.permissions);
  if ((permissions & DISCORD_ADMINISTRATOR) === DISCORD_ADMINISTRATOR) return true;
  const overwrite = input.overwrites.find((entry) => entry.type === 0 && entry.id === input.guildId);
  if (overwrite !== undefined) {
    permissions &= ~parseBits(overwrite.deny);
    permissions |= parseBits(overwrite.allow);
  }
  return (permissions & DISCORD_VIEW_CHANNEL) === DISCORD_VIEW_CHANNEL;
}
