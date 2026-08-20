export type StudioOwnerEnvironment = {
  STUDIO_OWNER_USER_ID?: unknown;
  STUDIO_OWNER_EMAIL?: unknown;
};

export type ConfiguredStudioOwner = {
  userId: string;
  email: string | null;
};

export function getConfiguredStudioOwner(
  environment: StudioOwnerEnvironment | null | undefined,
): ConfiguredStudioOwner | null {
  const userId = trimmedString(environment?.STUDIO_OWNER_USER_ID);
  if (!userId) return null;

  return {
    userId,
    email: trimmedString(environment?.STUDIO_OWNER_EMAIL),
  };
}

export function isConfiguredStudioOwner(
  authenticatedUser: { userId: string; email: string },
  configuredOwner: ConfiguredStudioOwner | null,
): boolean {
  if (!configuredOwner || authenticatedUser.userId !== configuredOwner.userId) {
    return false;
  }
  if (!configuredOwner.email) return true;
  return normalizedEmail(authenticatedUser.email) === normalizedEmail(configuredOwner.email);
}

function trimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function normalizedEmail(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}
