export const cacheScopeForSession = (userId: string, orgId: string | null | undefined) =>
  JSON.stringify([userId, orgId ?? null]);
