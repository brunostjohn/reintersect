import type { StoredBlock } from "./state";
import { Effect, Predicate } from "effect";
import { decodeState } from "./codec";
import { TEST_APP_ID, TEST_CONVERSATION_ID } from "./defaults";

export type StateRecord = Readonly<Record<string, unknown>>;

export const asRecord = (value: unknown): StateRecord => (Predicate.isRecord(value) ? value : {});

export const recordWithState = (stored: StoredBlock, now: number, state: unknown) => ({
  id: stored.id,
  appId: TEST_APP_ID,
  type: stored.def.type,
  props: stored.props,
  state,
  version: stored.revision,
  final: stored.final !== undefined,
  summary: stored.tree?.attrs.summary ?? stored.def["~spec"].title,
  conversationId: TEST_CONVERSATION_ID,
  replyId: null,
  createdAt: new Date(now),
  updatedAt: new Date(now),
});

export const blockRecord = (stored: StoredBlock, now: number) =>
  Effect.map(decodeState(stored.def, stored.state), (state) => recordWithState(stored, now, state));
