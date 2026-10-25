// i18n-ignore-file: storybook playground
import type { ChatScript, FakeCallCard, FakeStructuringEvent } from "@reintersect/chat-structuring";
import type { FakeStreamRow } from "./chatRowFixtures";
import { Array, Option, pipe } from "effect";
import { entryIdOf, memberIdOf, memberRow, PLAYGROUND_TEAM_ID, postIdOf } from "./chatRowFixtures";

interface CallScope {
  readonly script: ChatScript;
  readonly events: ReadonlyArray<FakeStructuringEvent>;
  readonly atMs: number;
  readonly at: (ms: number) => number;
}

const isCallCard = (event: FakeStructuringEvent): event is FakeCallCard =>
  event.kind === "callCard";

export const callRows = ({ script, events, atMs, at }: CallScope) => {
  const cards = Array.filter(Array.filter(events, isCallCard), (event) => event.atMs <= atMs);
  const host = Array.headNonEmpty(script.people);

  return Array.filterMap(cards, (started): Option.Option<FakeStreamRow> => {
    if (started.state !== "started") return Option.none();

    const endedAtMs = pipe(
      Array.findFirst(cards, (event) => event.callId === started.callId && event.state === "ended"),
      Option.map((ended) => ended.atMs),
      Option.getOrNull,
    );

    return Option.some({
      id: entryIdOf(at(started.atMs), started.callId),
      teamId: PLAYGROUND_TEAM_ID,
      kind: "call",
      messageId: null,
      postId: null,
      callId: started.callId,
      createdAt: at(started.atMs),
      message: undefined,
      post: undefined,
      call: {
        id: started.callId,
        postId: postIdOf(`call-${started.callId}`),
        title: null,
        status: endedAtMs === null ? "live" : "ended",
        scheduledFor: null,
        startedAt: at(started.atMs),
        durationSeconds: endedAtMs === null ? null : Math.round((endedAtMs - started.atMs) / 1000),
        endReason: null,
        processingStatus: endedAtMs === null ? "pending" : "ready",
        origin: "call",
        liveHeadline: null,
        summary: null,
        createdById: memberIdOf(host.id),
        createdBy: memberRow(host),
        participants: [],
      },
    });
  });
};
