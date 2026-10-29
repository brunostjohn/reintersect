import type { MemberEdit, SessionStep } from "#collab/owner/editSessions";
import type { FlushBuffer, OwnedLedger } from "#collab/owner/types";
import type { StoryEditorsMessage } from "#collab/ownership/events";
import { Array, Option, Order } from "effect";
import { noteEditors, pruneEditors } from "#collab/owner/editorWindow";
import { closeSessions, fillSessions, placeSessions } from "#collab/owner/editSessions";

interface EditorMessageOptions {
  readonly message: StoryEditorsMessage;
  readonly now: number;
}

interface CloseLedgerSessionsOptions {
  readonly now: number;
  readonly all: boolean;
}

const byEditTime = Order.mapInput(Order.number, ({ at }: MemberEdit) => at);

export const withMemberEdits = (buffer: FlushBuffer, edits: ReadonlyArray<MemberEdit>) => ({
  ...buffer,
  memberIds: [...buffer.memberIds, ...Array.map(edits, ({ memberId }) => memberId)],
  lastMemberEdit: Option.orElse(
    Option.map(
      Array.last(
        Array.sort(
          Array.filter(edits, ({ gate }) => gate === null),
          byEditTime,
        ),
      ),
      ({ memberId, at }) => ({ memberId, at: new Date(at) }),
    ),
    () => buffer.lastMemberEdit,
  ),
});

export const withSessionStep = (ledger: OwnedLedger, step: SessionStep): OwnedLedger => ({
  ...ledger,
  sessions: step.sessions,
  closedSessions: [...ledger.closedSessions, ...step.closed],
  buffer: {
    ...withMemberEdits(ledger.buffer, step.edits),
    blockOrigins: [...ledger.buffer.blockOrigins, ...step.patches],
  },
});

export const withEditorMessage = (ledger: OwnedLedger, { message, now }: EditorMessageOptions) => {
  const window = pruneEditors(noteEditors(ledger.editors, { ...message, now }), now);

  return withSessionStep(
    { ...ledger, editors: window },
    fillSessions({ sessions: ledger.sessions, window, now }),
  );
};

export const closeLedgerSessions = (
  ledger: OwnedLedger,
  { now, all }: CloseLedgerSessionsOptions,
) => {
  const closing = closeSessions({ sessions: ledger.sessions, now, all });
  const next: OwnedLedger = {
    ...ledger,
    editors: pruneEditors(ledger.editors, now),
    sessions: closing.sessions,
    closedSessions: [],
    buffer: {
      ...ledger.buffer,
      blockOrigins: [...ledger.buffer.blockOrigins, ...closing.patches],
    },
  };

  return [
    placeSessions([...ledger.closedSessions, ...closing.closed], ledger.story.core),
    next,
  ] as const;
};
