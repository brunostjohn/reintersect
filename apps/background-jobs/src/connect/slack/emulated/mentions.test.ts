import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SLACK_EMULATOR_CONNECT_APP, SlackEmulator } from "@reintersect/effect/test/slackEmulator";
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
});
