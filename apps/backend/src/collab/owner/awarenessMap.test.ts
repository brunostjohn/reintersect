import type { StoryStreamPhase, StoryStreamState } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { CaretJson } from "./awarenessCursor";
import type { Caret, MirrorRoom, RoomPlan } from "./awarenessTypes";
import type { OwnerView } from "./state";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, privateSection, text } from "@reintersect/story-doc/testing";
import { Array, Duration, HashMap, Option } from "effect";
import { agentClientId, mirrorClientId } from "./awarenessCodec";
import { readCaret, roomPositions, writeCaret } from "./awarenessCursor";
import {
  planAwareness,
  STORY_AGENT_CARET_COLOR,
  STORY_AGENT_CARET_STALE_AFTER,
  STORY_AWARENESS_MIRROR_CAP,
} from "./awarenessMap";
import { DesiredState } from "./awarenessTypes";
import {
  CORE,
  docOf,
  editDoc,
  P1,
  P3,
  PUBLIC,
  registered,
  SECTION,
  SECTION_ANCHOR,
  storyOf,
  TEAM,
  TEAM_VIEW,
  viewOf,
} from "./testFixtures";

const OWN_CLIENT_ID = 1;

const NO_STREAMS = new Map<string, StoryStreamState>();

const STREAMED = docOf(
  P1,
  paragraph("s_st1_0", text("Drafting")),
  privateSection({ blockId: "s9", gate: TEAM }, paragraph("s_st2_0", text("Private draft"))),
  P3,
);

interface MirrorRoomOptions {
  readonly view: OwnerView;
  readonly states?: ReadonlyArray<readonly [number, unknown]>;
}

interface MirroredFromOptions {
  readonly source: OwnerView;
  readonly clientId: number;
  readonly target: OwnerView;
}

const viewsOf = (core: Node) => {
  const story = registered(registered(storyOf(core), PUBLIC), TEAM_VIEW);

  return { team: viewOf(story, TEAM_VIEW), open: viewOf(story, PUBLIC) };
};

const positionsOf = (view: OwnerView) =>
  Option.getOrThrow(roomPositions(view.ydoc, view.projection.doc));

const textStart = (view: OwnerView, blockId: string) =>
  Option.getOrThrow(
    Array.findFirst(
      Array.range(0, view.projection.doc.content.size),
      (pos) => view.projection.doc.nodeAt(pos)?.attrs.blockId === blockId,
    ),
  ) + 1;

const selectionIn = (view: OwnerView, caret: Caret) =>
  Option.getOrThrow(writeCaret(positionsOf(view), caret));

const caretIn = (view: OwnerView, pos: number) => selectionIn(view, { anchor: pos, head: pos });

const member = (memberId: string, cursor: CaretJson | null) => ({
  user: { kind: "member", memberId, name: memberId, avatarUrl: null, color: "#3b82f6" },
  cursor,
});

const mirrorRoom = ({ view, states = [] }: MirrorRoomOptions): MirrorRoom => ({
  room: view.room,
  projection: view.projection,
  positions: roomPositions(view.ydoc, view.projection.doc),
  ownClientId: OWN_CLIENT_ID,
  states: new Map(states),
});

const streamsOf = (phase: StoryStreamPhase) =>
  new Map<string, StoryStreamState>([
    ["st1", { seq: 1, phase, updatedAt: 0 }],
    ["st2", { seq: 1, phase, updatedAt: 0 }],
  ]);

const desiredIn = (plans: ReadonlyArray<RoomPlan>, view: OwnerView) =>
  Option.getOrThrow(Array.findFirst(plans, (plan) => plan.room === view.room)).desired;

const writtenIn = (desired: HashMap.HashMap<number, DesiredState>, clientId: number) =>
  Option.getOrThrow(
    Option.map(
      Option.filter(HashMap.get(desired, clientId), DesiredState.$is("Write")),
      ({ json }) => JSON.parse(json),
    ),
  );

const mirroredFrom = ({ source, clientId, target }: MirroredFromOptions) =>
  mirrorClientId({ sourceRoom: source.room, sourceClientId: clientId, targetRoom: target.room });

describe("planAwareness", () => {
  it("mirrors a caret in text both views share, keeping who it is", () => {
    const { team, open } = viewsOf(CORE);
    const plans = planAwareness({
      rooms: [
        mirrorRoom({
          view: team,
          states: [[7, member("member-ada", caretIn(team, textStart(team, "p3") + 2))]],
        }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const mirrored = writtenIn(
      desiredIn(plans, open),
      mirroredFrom({ source: team, clientId: 7, target: open }),
    );
    const expected = textStart(open, "p3") + 2;

    expect(mirrored.user).toEqual(member("member-ada", null).user);
    expect(mirrored.mirror).toBe(true);
    expect(readCaret(positionsOf(open), mirrored.cursor)).toEqual(
      Option.some({ anchor: expected, head: expected }),
    );
  });

  it("carries the person's avatar across views", () => {
    const { team, open } = viewsOf(CORE);
    const avatarUrl = "https://images.reintersect.test/ada.png";
    const ada = member("member-ada", caretIn(team, textStart(team, "p3") + 2));
    const plans = planAwareness({
      rooms: [
        mirrorRoom({ view: team, states: [[7, { ...ada, user: { ...ada.user, avatarUrl } }]] }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const mirrored = writtenIn(
      desiredIn(plans, open),
      mirroredFrom({ source: team, clientId: 7, target: open }),
    );

    expect(mirrored.user.avatarUrl).toBe(avatarUrl);
  });

  it("maps a selection from the narrower view into the wider one", () => {
    const { team, open } = viewsOf(CORE);
    const start = textStart(open, "p1");
    const selection = selectionIn(open, { anchor: start, head: start + 6 });
    const plans = planAwareness({
      rooms: [
        mirrorRoom({ view: team }),
        mirrorRoom({ view: open, states: [[8, member("member-bob", selection)]] }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const mirrored = writtenIn(
      desiredIn(plans, team),
      mirroredFrom({ source: open, clientId: 8, target: team }),
    );

    expect(readCaret(positionsOf(team), mirrored.cursor)).toEqual(
      Option.some({ anchor: textStart(team, "p1"), head: textStart(team, "p1") + 6 }),
    );
  });

  it("keeps the person but drops a caret inside text the other view can't see", () => {
    const { team, open } = viewsOf(CORE);
    const plans = planAwareness({
      rooms: [
        mirrorRoom({
          view: team,
          states: [[7, member("member-ada", caretIn(team, textStart(team, "p2") + 3))]],
        }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const mirrored = writtenIn(
      desiredIn(plans, open),
      mirroredFrom({ source: team, clientId: 7, target: open }),
    );

    expect(mirrored.user.memberId).toBe("member-ada");
    expect(mirrored.cursor).toBeNull();
  });

  it("drops a selection that reaches into hidden text", () => {
    const { team, open } = viewsOf(CORE);
    const reaching = selectionIn(team, {
      anchor: textStart(team, "p1"),
      head: textStart(team, "p2") + 2,
    });
    const plans = planAwareness({
      rooms: [
        mirrorRoom({ view: team, states: [[7, member("member-ada", reaching)]] }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const mirrored = writtenIn(
      desiredIn(plans, open),
      mirroredFrom({ source: team, clientId: 7, target: open }),
    );

    expect(mirrored.cursor).toBeNull();
  });

  it("never mirrors a room into itself", () => {
    const { team, open } = viewsOf(CORE);
    const plans = planAwareness({
      rooms: [
        mirrorRoom({ view: team, states: [[7, member("member-ada", null)]] }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });

    expect(HashMap.size(desiredIn(plans, team))).toBe(0);
    expect(HashMap.size(desiredIn(plans, open))).toBe(1);
  });

  it("skips mirrored states, the room's own client and anything that isn't a member", () => {
    const { team, open } = viewsOf(CORE);
    const plans = planAwareness({
      rooms: [
        mirrorRoom({
          view: team,
          states: [
            [9, { ...member("member-bob", null), mirror: true }],
            [OWN_CLIENT_ID, member("member-owner", null)],
            [10, { user: { kind: "agent", writing: true }, cursor: null }],
            [11, {}],
            [12, { user: { kind: "member" } }],
          ],
        }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });

    expect(HashMap.size(desiredIn(plans, open))).toBe(0);
  });

  it("keeps the last mirrored caret while the source room has edits the owner hasn't folded", () => {
    const { team, open } = viewsOf(CORE);
    const caret = caretIn(team, textStart(team, "p3") + 1);

    editDoc(team.ydoc, docOf(paragraph("p1", text("Public plan, longer")), SECTION, P3));

    const plans = planAwareness({
      rooms: [
        mirrorRoom({
          view: team,
          states: [
            [7, member("member-ada", caret)],
            [8, member("member-bob", null)],
          ],
        }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const desired = desiredIn(plans, open);

    expect(HashMap.get(desired, mirroredFrom({ source: team, clientId: 7, target: open }))).toEqual(
      Option.some(DesiredState.Keep()),
    );
    expect(
      writtenIn(desired, mirroredFrom({ source: team, clientId: 8, target: open })).cursor,
    ).toBeNull();
  });

  it("drops a hidden caret at once even while the target room has unfolded edits", () => {
    const { team, open } = viewsOf(CORE);

    editDoc(open.ydoc, docOf(paragraph("p1", text("Public plan, longer")), SECTION_ANCHOR, P3));

    const plans = planAwareness({
      rooms: [
        mirrorRoom({
          view: team,
          states: [
            [7, member("member-ada", caretIn(team, textStart(team, "p2") + 3))],
            [8, member("member-bob", caretIn(team, textStart(team, "p3") + 1))],
          ],
        }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const desired = desiredIn(plans, open);

    expect(
      writtenIn(desired, mirroredFrom({ source: team, clientId: 7, target: open })).cursor,
    ).toBeNull();
    expect(HashMap.get(desired, mirroredFrom({ source: team, clientId: 8, target: open }))).toEqual(
      Option.some(DesiredState.Keep()),
    );
  });

  it.each(["open", "done"] as const)(
    "shows the agent caret at the end of a stream that's %s in every view that can see it",
    (phase) => {
      const { team, open } = viewsOf(STREAMED);
      const plans = planAwareness({
        rooms: [mirrorRoom({ view: team }), mirrorRoom({ view: open })],
        streams: streamsOf(phase),
        now: 0,
      });
      const agent = writtenIn(
        desiredIn(plans, open),
        agentClientId({ streamId: "st1", targetRoom: open.room }),
      );
      const end = textStart(open, "s_st1_0") + "Drafting".length;
      const privateAgent = writtenIn(
        desiredIn(plans, team),
        agentClientId({ streamId: "st2", targetRoom: team.room }),
      );

      expect(agent.user).toEqual({ kind: "agent", writing: true, color: STORY_AGENT_CARET_COLOR });
      expect(readCaret(positionsOf(open), agent.cursor)).toEqual(
        Option.some({ anchor: end, head: end }),
      );
      expect(
        HashMap.has(
          desiredIn(plans, open),
          agentClientId({ streamId: "st2", targetRoom: open.room }),
        ),
      ).toBe(false);
      expect(privateAgent.user.kind).toBe("agent");
    },
  );

  it("shows no agent caret once a stream has ended", () => {
    const { team, open } = viewsOf(STREAMED);
    const plans = planAwareness({
      rooms: [mirrorRoom({ view: team }), mirrorRoom({ view: open })],
      streams: streamsOf("ended"),
      now: 0,
    });

    expect(Array.map(plans, ({ desired }) => HashMap.size(desired))).toEqual([0, 0]);
  });

  it("drops the agent caret of a stream that has had no frame for 30 seconds", () => {
    const { team, open } = viewsOf(STREAMED);
    const staleAt = Duration.toMillis(STORY_AGENT_CARET_STALE_AFTER);
    const planAt = (now: number) =>
      planAwareness({
        rooms: [mirrorRoom({ view: team }), mirrorRoom({ view: open })],
        streams: streamsOf("open"),
        now,
      });
    const agentId = agentClientId({ streamId: "st1", targetRoom: open.room });

    expect(HashMap.has(desiredIn(planAt(staleAt - 1), open), agentId)).toBe(true);
    expect(Array.map(planAt(staleAt), ({ desired }) => HashMap.size(desired))).toEqual([0, 0]);
  });

  it("caps the states mirrored into one room and keeps the same ones each time", () => {
    const { team, open } = viewsOf(CORE);
    const clients = Array.range(100, 159);
    const plans = planAwareness({
      rooms: [
        mirrorRoom({
          view: team,
          states: Array.map(
            clients,
            (clientId) => [clientId, member(`member-${clientId}`, null)] as const,
          ),
        }),
        mirrorRoom({ view: open }),
      ],
      streams: NO_STREAMS,
      now: 0,
    });
    const plan = Option.getOrThrow(Array.findFirst(plans, ({ room }) => room === open.room));

    expect(HashMap.size(plan.desired)).toBe(STORY_AWARENESS_MIRROR_CAP);
    expect(plan.overflow).toBe(clients.length - STORY_AWARENESS_MIRROR_CAP);
    expect(
      HashMap.has(plan.desired, mirroredFrom({ source: team, clientId: 149, target: open })),
    ).toBe(true);
    expect(
      HashMap.has(plan.desired, mirroredFrom({ source: team, clientId: 150, target: open })),
    ).toBe(false);
  });
});
