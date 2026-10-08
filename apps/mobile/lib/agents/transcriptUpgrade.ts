export const LEGACY_SCHEMA_VERSION = 1;

export interface LegacyReplyEvent {
  parentId?: string | null;
  assistantMessage?: { schemaVersion: number } | null;
}

export const hasLegacyReply = (events: readonly LegacyReplyEvent[]) =>
  events.some(
    ({ parentId, assistantMessage }) =>
      parentId == null && assistantMessage?.schemaVersion === LEGACY_SCHEMA_VERSION,
  );
