import type { CallRoomView } from "$lib/components/calls/room/types";
import type {
  CallContextTabArgs,
  CallParticipantView,
  CallReassignTarget,
} from "$lib/components/calls/types";
import { Array } from "effect";
import { parseCallIdentity } from "$lib/components/calls/room/participantView";

type StageContextRoom = Pick<
  CallRoomView,
  | "agenda"
  | "doIts"
  | "items"
  | "topics"
  | "local"
  | "participants"
  | "dismissItem"
  | "reassignItem"
>;

type ContextFeed = Pick<CallRoomView, "echoes" | "items">;

export interface StageContextArgsOptions {
  readonly args: CallContextTabArgs;
  readonly room: StageContextRoom;
  readonly live: Pick<CallContextTabArgs, "doIt" | "doItBlocked" | "doItItem">;
}

export const reassignTargetsOf = (participants: readonly CallParticipantView[]) =>
  Array.map(
    Array.filter(participants, ({ kind }) => kind !== "agent"),
    ({ identity, name }): CallReassignTarget => ({ identity, name }),
  );

export const viewerMemberIdOf = (identity: string) => {
  const viewer = parseCallIdentity(identity);

  return viewer.kind === "member" ? viewer.id : null;
};

export const stageContextArgs = ({
  args,
  room,
  live,
}: StageContextArgsOptions): CallContextTabArgs => ({
  ...args,
  ...live,
  agenda: room.agenda,
  doIts: room.doIts,
  items: room.items,
  topicsRevision: room.topics?.revision ?? null,
  viewerMemberId: viewerMemberIdOf(room.local.identity),
  reassignTargets: reassignTargetsOf(room.participants),
  dismissItem: (itemId) => room.dismissItem(itemId),
  reassignItem: (itemId, identity) => room.reassignItem(itemId, identity),
});

export const seenInContext = ({ echoes, items }: ContextFeed): ReadonlySet<string> =>
  new Set([...Array.map(echoes, ({ id }) => id), ...Array.map(items, ({ id }) => id)]);

export const unseenInContext = ({ echoes, items }: ContextFeed, seen: ReadonlySet<string>) =>
  Array.length(
    Array.filter(
      Array.dedupe([
        ...Array.map(echoes, ({ id }) => id),
        ...Array.map(
          Array.filter(items, ({ status }) => status === "open"),
          ({ id }) => id,
        ),
      ]),
      (id) => !seen.has(id),
    ),
  );
