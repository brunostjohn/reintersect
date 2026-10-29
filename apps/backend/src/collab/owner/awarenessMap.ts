import type { StoryStreams } from "@reintersect/story-doc";
import type { CaretJson } from "#collab/owner/awarenessCursor";
import type { MirrorRoom, RoomPlan } from "#collab/owner/awarenessTypes";
import { mapSelection } from "@reintersect/story-doc";
import { Array, Duration, HashMap, Option, Order, pipe, Schema } from "effect";
import { agentClientId, mirrorClientId } from "#collab/owner/awarenessCodec";
import { CaretJsonSchema, readCaret, streamEnd, writeCaret } from "#collab/owner/awarenessCursor";
import { DesiredState } from "#collab/owner/awarenessTypes";

export const STORY_AWARENESS_MIRROR_CAP = 50;

export const STORY_AGENT_CARET_COLOR = "#71717a";

export const STORY_AGENT_CARET_STALE_AFTER = Duration.seconds(30);

const AGENT_CARET_STALE_MILLIS = Duration.toMillis(STORY_AGENT_CARET_STALE_AFTER);

const HexColorSchema = Schema.String.pipe(Schema.pattern(/^#[0-9a-fA-F]{6}$/));

const MirroredStateSchema = Schema.Struct({ mirror: Schema.Literal(true) });

const MemberUserSchema = Schema.Struct({
  kind: Schema.Literal("member"),
  memberId: Schema.NonEmptyString,
  name: Schema.String,
  avatarUrl: Schema.optional(Schema.NullOr(Schema.String)),
  color: Schema.optional(Schema.String),
});

const PresenceStateSchema = Schema.Struct({ user: MemberUserSchema });

const CaretStateSchema = Schema.Struct({ cursor: CaretJsonSchema });

type MemberUser = typeof MemberUserSchema.Type;

type Candidate = readonly [number, DesiredState];

interface MirrorPair {
  readonly source: MirrorRoom;
  readonly target: MirrorRoom;
}

export interface PlanAwarenessOptions {
  readonly rooms: ReadonlyArray<MirrorRoom>;
  readonly streams: StoryStreams;
  readonly now: number;
}

interface AgentsIntoOptions extends Pick<PlanAwarenessOptions, "streams" | "now"> {
  readonly target: MirrorRoom;
}

const byRoom = Order.mapInput(Order.string, ({ room }: MirrorRoom) => room);

const byClientId = Order.mapInput(
  Order.number,
  ([clientId]: readonly [number, unknown]) => clientId,
);

const memberStateJson = (user: MemberUser, cursor: CaretJson | null) =>
  JSON.stringify({
    user: {
      kind: user.kind,
      memberId: user.memberId,
      name: user.name,
      avatarUrl: user.avatarUrl,
      color: Option.getOrUndefined(Schema.decodeUnknownOption(HexColorSchema)(user.color)),
    },
    cursor,
    mirror: true,
  });

const agentStateJson = (cursor: CaretJson) =>
  JSON.stringify({
    user: { kind: "agent", writing: true, color: STORY_AGENT_CARET_COLOR },
    cursor,
    mirror: true,
  });

const mappedCursor = ({ source, target }: MirrorPair, caret: CaretJson) =>
  Option.flatMap(source.positions, (from) =>
    Option.flatMap(readCaret(from, caret), (absolute) =>
      Option.match(mapSelection({ from: source.projection, to: target.projection, ...absolute }), {
        onNone: () => Option.some<CaretJson | null>(null),
        onSome: (mapped) =>
          Option.map(target.positions, (to): CaretJson | null =>
            Option.getOrNull(writeCaret(to, mapped)),
          ),
      }),
    ),
  );

const desiredMirror = (pair: MirrorPair, state: unknown) => {
  if (Option.isSome(Schema.decodeUnknownOption(MirroredStateSchema)(state))) return Option.none();

  return Option.map(Schema.decodeUnknownOption(PresenceStateSchema)(state), ({ user }) =>
    Option.match(Schema.decodeUnknownOption(CaretStateSchema)(state), {
      onNone: () => DesiredState.Write({ json: memberStateJson(user, null) }),
      onSome: ({ cursor }) =>
        Option.match(mappedCursor(pair, cursor), {
          onNone: () => DesiredState.Keep(),
          onSome: (mapped) => DesiredState.Write({ json: memberStateJson(user, mapped) }),
        }),
    }),
  );
};

const mirrorsInto = (rooms: ReadonlyArray<MirrorRoom>, target: MirrorRoom) =>
  pipe(
    rooms,
    Array.filter((source) => source.room !== target.room),
    Array.flatMap((source) =>
      pipe(
        Array.fromIterable(source.states),
        Array.filter(([clientId]) => clientId !== source.ownClientId),
        Array.sort(byClientId),
        Array.filterMap(([clientId, state]) =>
          Option.map(
            desiredMirror({ source, target }, state),
            (desired): Candidate => [
              mirrorClientId({
                sourceRoom: source.room,
                sourceClientId: clientId,
                targetRoom: target.room,
              }),
              desired,
            ],
          ),
        ),
      ),
    ),
  );

const agentsInto = ({ streams, now, target }: AgentsIntoOptions) =>
  pipe(
    Array.fromIterable(streams),
    Array.filterMap(([streamId, { phase, updatedAt }]) =>
      Option.liftPredicate(
        streamId,
        () => phase !== "ended" && now - updatedAt < AGENT_CARET_STALE_MILLIS,
      ),
    ),
    Array.sort(Order.string),
    Array.filterMap((streamId) =>
      Option.map(
        streamEnd(target.projection.doc, streamId),
        (end): Candidate => [
          agentClientId({ streamId, targetRoom: target.room }),
          Option.match(
            Option.flatMap(target.positions, (to) => writeCaret(to, { anchor: end, head: end })),
            {
              onNone: () => DesiredState.Keep(),
              onSome: (cursor) => DesiredState.Write({ json: agentStateJson(cursor) }),
            },
          ),
        ],
      ),
    ),
  );

export const planAwareness = ({ rooms, streams, now }: PlanAwarenessOptions) => {
  const sorted = Array.sort(rooms, byRoom);

  return Array.map(sorted, (target): RoomPlan => {
    const candidates = [...agentsInto({ streams, now, target }), ...mirrorsInto(sorted, target)];

    return {
      room: target.room,
      desired: HashMap.fromIterable(Array.take(candidates, STORY_AWARENESS_MIRROR_CAP)),
      overflow: Math.max(0, candidates.length - STORY_AWARENESS_MIRROR_CAP),
    };
  });
};
