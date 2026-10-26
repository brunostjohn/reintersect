import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_USER_GROUPS,
  SlackEmulator,
} from "@reintersect/effect/test/slackEmulator";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedConnectLayer,
  postFromSlack,
  SLACK_PEER_ID,
} from "./fixtures";
import { hostPosts, startHostConversation } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

interface RosterPersonOptions {
  readonly externalUserId: string;
  readonly displayName: string;
}

interface RosterRowOptions extends RosterPersonOptions {
  readonly state?: "present" | "left";
}

const onRoster = ({ externalUserId, displayName, state = "present" }: RosterRowOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChannelMember.create({
      data: { peerId: SLACK_PEER_ID, externalUserId, displayName, state },
      select: { id: true },
    }),
  );

const pickedFromRoster = (person: RosterPersonOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const member = yield* onRoster(person);
    const actor = yield* db.actor.create({
      data: {
        kind: "external",
        sourcePeerId: SLACK_PEER_ID,
        externalUserId: person.externalUserId,
        displayName: person.displayName,
        externalWorkspaceName: "Acme",
      },
      select: { id: true },
    });

    yield* db.connectChannelMember.update({
      where: { id: member.id },
      data: { actorId: actor.id },
    });

    return actor.id;
  });

const externalActor = ({ externalUserId, displayName }: RosterPersonOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.actor.create({
      data: {
        kind: "external",
        sourcePeerId: SLACK_PEER_ID,
        externalUserId,
        displayName,
        externalWorkspaceName: "Acme",
      },
      select: { id: true },
    }),
  );

const appInChannel = (person: RosterPersonOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const actor = yield* externalActor(person);

    yield* db.connectChannelMember.create({
      data: { peerId: SLACK_PEER_ID, ...person, isBot: true, actorId: actor.id },
      select: { id: true },
    });

    return actor.id;
  });

interface UserGroupOptions {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly linked: boolean;
}

const userGroup = ({ id, handle, name, linked }: UserGroupOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const actor = yield* Effect.if(linked, {
      onTrue: () => Effect.asSome(externalActor({ externalUserId: id, displayName: handle })),
      onFalse: () => Effect.succeedNone,
    });

    return yield* db.connectChatUserGroup.create({
      data: {
        peerId: SLACK_PEER_ID,
        externalGroupId: id,
        handle,
        displayName: name,
        actorId: Option.getOrNull(Option.map(actor, ({ id: actorId }) => actorId)),
      },
      select: { id: true, actorId: true },
    });
  });

const mentionsIn = (document: JSONContent): ReadonlyArray<JSONContent> => [
  ...(document.type === "mention" ? [document] : []),
  ...Array.flatMap(document.content ?? [], mentionsIn),
];

describe("Mentions between the host circle and the emulator", () => {
  it.live(
    "pings a roster person on Slack and mirrors their reply's mentions back as people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        yield* connectEmulatedChannel;

        const { ada, grace, linus } = emulator.people;
        const graceActorId = yield* pickedFromRoster({
          externalUserId: grace.id,
          displayName: "Grace Hopper",
        });

        yield* onRoster({ externalUserId: ada.id, displayName: "Ada Lovelace" });
        yield* onRoster({ externalUserId: linus.id, displayName: "Linus Pauling", state: "left" });
        yield* startHostConversation({
          title: "Pricing page",
          content: documentNode([
            paragraphNode([
              textNode("Can you check this, "),
              personMentionNode(graceActorId, "Grace Hopper"),
              textNode("?"),
            ]),
          ]),
        });
        yield* drainConnect;

        const post = Option.getOrThrow(
          Array.findFirst(
            yield* emulator.history(emulator.channels.launch),
            ({ user }) => user === BOT,
          ),
        );

        yield* postFromSlack({
          as: "grace",
          text: `Looks right. <@${ada.id}> can you sign off? cc <@${linus.id}> <!subteam^S0DESIGN|@design> <!here>`,
          threadTs: post.ts,
        });
        yield* drainConnect;

        const [conversation] = yield* hostPosts;
        const reply = Option.getOrThrow(Array.head(conversation?.comments ?? []));
        const adaActor = yield* db.actor.findUniqueOrThrow({
          where: {
            sourcePeerId_externalUserId: { sourcePeerId: SLACK_PEER_ID, externalUserId: ada.id },
          },
          select: { id: true },
        });
        const adaOnRoster = yield* db.connectChannelMember.findUniqueOrThrow({
          where: { peerId_externalUserId: { peerId: SLACK_PEER_ID, externalUserId: ada.id } },
          select: { actorId: true },
        });

        expect(JSON.stringify(post.blocks)).toContain(
          JSON.stringify({ type: "user", user_id: grace.id }),
        );
        expect(post.text).toContain(`Can you check this, <@${grace.id}>?`);
        expect(post.text).not.toContain("@Grace Hopper");
        expect(Array.map(mentionsIn(reply.content), ({ attrs }) => attrs)).toEqual([
          expect.objectContaining({ itemType: "person", id: adaActor.id, text: "Ada Lovelace" }),
        ]);
        expect(adaOnRoster.actorId).toBe(adaActor.id);
        expect(JSON.stringify(reply.content)).toContain("@Linus Pauling");
        expect(JSON.stringify(reply.content)).toContain("@design");
        expect(JSON.stringify(reply.content)).toContain("@here");
        expect(JSON.stringify(reply.content)).not.toContain("subteam");
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "pages a Slack user group and an app from the host and mirrors both back as mentions",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        yield* connectEmulatedChannel;

        const [oncall] = SLACK_EMULATOR_USER_GROUPS;
        const pagerActorId = yield* appInChannel({
          externalUserId: "U0PAGERBOT",
          displayName: "Pager",
        });
        const paged = yield* userGroup({ ...oncall, linked: true });
        const design = yield* userGroup({
          id: "S0DESIGN",
          handle: "design",
          name: "Design",
          linked: false,
        });

        yield* startHostConversation({
          title: "Site down",
          content: documentNode([
            paragraphNode([
              textNode("Paging "),
              personMentionNode(paged.actorId ?? "", oncall.handle),
              textNode(" and "),
              personMentionNode(pagerActorId, "Pager"),
              textNode(", the site is down"),
            ]),
          ]),
        });
        yield* drainConnect;

        const post = Option.getOrThrow(
          Array.findFirst(
            yield* emulator.history(emulator.channels.launch),
            ({ user }) => user === BOT,
          ),
        );

        yield* postFromSlack({
          as: "grace",
          text: "On it. <!subteam^S0DESIGN> and <@U0PAGERBOT> are looking",
          threadTs: post.ts,
        });
        yield* drainConnect;

        const [conversation] = yield* hostPosts;
        const reply = Option.getOrThrow(Array.head(conversation?.comments ?? []));
        const designLinked = yield* db.connectChatUserGroup.findUniqueOrThrow({
          where: { id: design.id },
          select: { actorId: true },
        });

        expect(JSON.stringify(post.blocks)).toContain(
          JSON.stringify({ type: "usergroup", usergroup_id: oncall.id }),
        );
        expect(JSON.stringify(post.blocks)).toContain(
          JSON.stringify({ type: "user", user_id: "U0PAGERBOT" }),
        );
        expect(post.text).toContain(
          `Paging <!subteam^${oncall.id}> and <@U0PAGERBOT>, the site is down`,
        );
        expect(designLinked.actorId).not.toBeNull();
        expect(Array.map(mentionsIn(reply.content), ({ attrs }) => attrs)).toEqual([
          expect.objectContaining({
            itemType: "person",
            id: designLinked.actorId,
            text: "design",
          }),
          expect.objectContaining({ itemType: "person", id: pagerActorId, text: "Pager" }),
        ]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
