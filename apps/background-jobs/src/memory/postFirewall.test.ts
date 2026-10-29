import type { MemoryLinkedRecord } from "#memory/sourceLinks";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { createAllDbsLayer, FRENS_TEAM_ID } from "@reintersect/zero/test";
import { Array, Effect, HashMap, HashSet, Option, Order } from "effect";
import { REPLY_EVENT_SELECT } from "#memory/postEntries";
import {
  firstPostMemoryRun,
  loadPostFirewall,
  postEntryLinks,
  postRunEnd,
  postRunReadScopes,
} from "#memory/postFirewall";
import { seedConnectedCircle } from "#testFixtures/connectedCircles";

const ORGANIZATION_ID = "org-1";
const TEAM_ID = "circle-1";

const entry = (eventId: string) => ({ eventId, text: `text of ${eventId}` });

const ENTRIES = [entry("post"), entry("e1"), entry("e2"), entry("e3"), entry("e4")];

describe("firstPostMemoryRun", () => {
  it("keeps the whole window in one open run outside a connected circle", () => {
    expect(firstPostMemoryRun(ENTRIES, Option.none())).toStrictEqual({
      entries: ENTRIES,
      next: Option.none(),
      run: "open",
    });
  });

  it("stops a shared run at the first entry that stays in this workspace", () => {
    const local = Option.some(HashSet.make("e2", "e3"));

    expect(firstPostMemoryRun(ENTRIES, local)).toStrictEqual({
      entries: [entry("post"), entry("e1")],
      next: Option.some(entry("e2")),
      run: "shared",
    });
    expect(firstPostMemoryRun(ENTRIES.slice(2), local)).toStrictEqual({
      entries: [entry("e2"), entry("e3")],
      next: Option.some(entry("e4")),
      run: "local",
    });
    expect(firstPostMemoryRun(ENTRIES.slice(4), local)).toStrictEqual({
      entries: [entry("e4")],
      next: Option.none(),
      run: "shared",
    });
  });

  it("keeps a conversation that never crosses in one local run", () => {
    const local = Option.some(HashSet.make("post", "e1", "e2", "e3", "e4"));

    expect(firstPostMemoryRun(ENTRIES, local)).toMatchObject({
      entries: ENTRIES,
      next: Option.none(),
      run: "local",
    });
  });
});

describe("postRunEnd", () => {
  const events = [{ id: "e1" }, { id: "agent" }, { id: "e2" }, { id: "e3" }];

  it("ends the run on the event just before the next run, agent replies included", () => {
    expect(postRunEnd(events, Option.some({ eventId: "e2" }))).toStrictEqual(
      Option.some({ id: "agent" }),
    );
  });

  it("ends on the post itself when the next run starts at the first reply", () => {
    expect(postRunEnd(events, Option.some({ eventId: "e1" }))).toStrictEqual(Option.none());
  });

  it("ends on the last event when nothing follows", () => {
    expect(postRunEnd(events, Option.none())).toStrictEqual(Option.some({ id: "e3" }));
  });
});

describe("postRunReadScopes", () => {
  const circle = { kind: "circle", organizationId: ORGANIZATION_ID, teamId: TEAM_ID } as const;
  const workspace = { kind: "workspace", organizationId: ORGANIZATION_ID };

  it("reads the circle alone for a shared run and the workspace alone for a local run", () => {
    const options = { circle, privateSource: false };

    expect(postRunReadScopes({ ...options, run: "open" })).toStrictEqual([circle, workspace]);
    expect(postRunReadScopes({ ...options, run: "shared" })).toStrictEqual([circle]);
    expect(postRunReadScopes({ ...options, run: "local" })).toStrictEqual([workspace]);
  });

  it("never reads the workspace for a private source", () => {
    const options = { circle, privateSource: true };

    expect(postRunReadScopes({ ...options, run: "open" })).toStrictEqual([circle]);
    expect(postRunReadScopes({ ...options, run: "shared" })).toStrictEqual([circle]);
    expect(postRunReadScopes({ ...options, run: "local" })).toStrictEqual([]);
  });
});

describe("postEntryLinks", () => {
  const issueUrl = "https://linear.app/reintersect/issue/REI-123";
  const issue: MemoryLinkedRecord = {
    about: "The digest window moves to Friday.",
    connectorResourceId: "resource-issue",
    excerpt: null,
    externalRef: "linear:issue:REI-123",
    heading: `REI-123 · Move the digest window (${issueUrl})`,
    kind: "issue",
    publicContent: false,
    publicHeading: `REI-123 (${issueUrl})`,
    site: null,
    source: "Linear",
    url: issueUrl,
  };
  const links = HashMap.make(["e1", [issue]], ["e2", [issue]]);
  const shared = { ...issue, about: null, heading: `REI-123 (${issueUrl})` };

  it("keeps a connector's details outside a connected circle", () => {
    expect(postEntryLinks({ firewall: Option.none(), key: "e1", links })).toStrictEqual([issue]);
  });

  it("keeps only the link on an entry that crosses and everything on one that stays local", () => {
    const firewall = Option.some(HashSet.make("e2"));

    expect(postEntryLinks({ firewall, key: "e1", links })).toStrictEqual([shared]);
    expect(postEntryLinks({ firewall, key: "e2", links })).toStrictEqual([issue]);
  });
});

const CHAT_POST_ID = "firewall-chat-post";

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

const said = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("loadPostFirewall", () => {
  it.effect(
    "keeps a conversation that came from chat local to this workspace's memory",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: CHAT_POST_ID,
            teamId: FRENS_TEAM_ID,
            authorId: CIRCLE_AGENT_ACTOR_ID,
            fromChat: true,
            title: EMPTY_DOC,
            content: EMPTY_DOC,
          },
        });
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: "firewall-said",
              postId: CHAT_POST_ID,
              teamId: FRENS_TEAM_ID,
              authorId: BRUNO_MEMBER_ID,
              content: said("Thursday works."),
            },
            {
              id: "firewall-internal",
              postId: CHAT_POST_ID,
              teamId: FRENS_TEAM_ID,
              authorId: BRUNO_MEMBER_ID,
              content: said("Our margin is thin."),
              internal: true,
            },
          ],
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: [
            {
              id: "firewall-e1",
              replyId: "firewall-said",
              rootPostId: CHAT_POST_ID,
              sortPath: "a",
            },
            {
              id: "firewall-e2",
              replyId: "firewall-internal",
              rootPostId: CHAT_POST_ID,
              sortPath: "b",
            },
          ],
        });

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { rootPostId: CHAT_POST_ID },
          orderBy: { sortPath: "asc" },
          select: REPLY_EVENT_SELECT,
        });
        const root = {
          id: CHAT_POST_ID,
          appStreamId: null,
          author: { kind: "agent" as const },
          teamId: FRENS_TEAM_ID,
        };

        expect(yield* loadPostFirewall(root, events)).toStrictEqual(Option.none());

        yield* seedConnectedCircle(FRENS_TEAM_ID);

        const local = Option.getOrThrow(yield* loadPostFirewall(root, events));

        expect(Array.sort(HashSet.toValues(local), Order.string)).toStrictEqual([
          CHAT_POST_ID,
          "firewall-e1",
          "firewall-e2",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
