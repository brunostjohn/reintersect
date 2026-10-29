import type { StoredStoryPayload } from "@reintersect/background-jobs";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, HashSet } from "effect";
import { EMPTY_STORY_RESOURCES } from "#publicLinks/snapshot/storyMedia";
import { pruneStoredStory, publicStory, storyEvidenceKeys } from "./readStory";

const AT = DateTime.unsafeMake(Date.UTC(2026, 9, 20, 9));

const PERSON = {
  id: "actor-ada",
  name: "Ada",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
} as const;

const DEPARTED = { ...PERSON, id: "actor-ben", name: "Ben" };

interface CiteOptions {
  readonly keys: ReadonlyArray<string>;
  readonly machine: boolean;
  readonly deletable?: boolean;
}

const cite = ({ keys, machine, deletable = false }: CiteOptions) => ({
  type: "storyCite",
  attrs: { keys, machine, deletable },
});

const text = (words: string, marks: ReadonlyArray<unknown> = []) =>
  marks.length === 0 ? { type: "text", text: words } : { type: "text", text: words, marks };

const paragraph = (...content: ReadonlyArray<unknown>) => ({ type: "paragraph", content });

const doc = (...content: ReadonlyArray<unknown>) => ({ type: "doc", content });

const quote = (keys: ReadonlyArray<string>, words: string) => ({
  type: "storyQuote",
  attrs: { kind: "message", author: { name: "Ada", avatarUrl: null }, place: null, at: null, keys },
  content: [paragraph(text(words))],
});

const prose = (id: string, machine: boolean, content: ReadonlyArray<unknown>) =>
  ({ _tag: "prose", id, region: "body", machine, content: doc(...content) }) as const;

const message = (id: string, fileIds: ReadonlyArray<string> = []) => ({
  id,
  author: PERSON,
  createdAt: AT,
  content: doc(paragraph(text(id))),
  fileIds,
});

const GONE = "chatMessage:message-gone";

const LIVE = "chatMessage:message-live";

const FILE_RESOURCE = {
  kind: "image",
  name: "plan.png",
  mimeType: "image/png",
  size: 10,
  url: "/public-links/t/files/file-live",
} as const;

const STORED: StoredStoryPayload = {
  masthead: {
    emoji: "📱",
    title: "Mobile app",
    phase: "doing",
    whereStands: "The beta ships on Thursday.",
    people: [PERSON, DEPARTED],
  },
  blocks: [
    prose("quote-only", true, [quote([GONE], "Gone words")]),
    prose("person-list", false, [
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [paragraph(text("My own words stay.")), quote([GONE], "Gone words")],
          },
        ],
      },
    ]),
    prose("machine-sentences", true, [
      paragraph(
        text("Kai shipped build 41. ", [cite({ keys: [GONE], machine: true })]),
        text("Grace is testing today.", [cite({ keys: [LIVE], machine: true })]),
      ),
    ]),
    prose("machine-gone", true, [
      paragraph(text("Only gone.", [cite({ keys: [GONE], machine: true })])),
    ]),
    prose("person-cites-gone", false, [
      paragraph(text("I said this.", [cite({ keys: [GONE], machine: false })])),
    ]),
    prose("media", false, [
      { type: "image", attrs: { id: "file-live" } },
      { type: "image", attrs: { id: "file-gone" } },
    ]),
    {
      _tag: "messageRun",
      id: "run",
      region: "body",
      circle: { name: "Product", emoji: null },
      messages: [message("message-live", ["file-live"]), message("message-gone")],
    },
    {
      _tag: "agentRun",
      id: "agent",
      region: "body",
      title: "Research",
      agent: { name: "Reintersect", seed: "chat-1", harness: null },
      turns: [
        { _tag: "assistant", id: "event-live", createdAt: AT, parts: [] },
        { _tag: "assistant", id: "event-gone", createdAt: AT, parts: [] },
      ],
    },
    {
      _tag: "decisions",
      id: "decisions",
      region: "live",
      items: [
        { id: "decision-gone", title: "Ship it", summary: null, decidedAt: AT, circle: null },
      ],
    },
  ],
  resources: {
    ...EMPTY_STORY_RESOURCES,
    files: { "file-live": FILE_RESOURCE, "file-gone": { ...FILE_RESOURCE, name: "gone.png" } },
  },
  mastheadCites: [{ kind: "chatMessage", id: "message-live" }],
};

const LIVE_KEYS = HashSet.make(LIVE, "file:file-live", "agentMessage:event-live");

const pruned = pruneStoredStory(STORED, {
  liveKeys: LIVE_KEYS,
  activePeople: HashSet.make(PERSON.id),
});

const shown = publicStory(pruned);

const blockOf = (id: string) => Array.findFirst(shown.blocks, (block) => block.id === id);

describe("storyEvidenceKeys", () => {
  it("lists every message, file, turn and decision the story shows, once each", () => {
    expect(storyEvidenceKeys(STORED)).toStrictEqual([
      LIVE,
      GONE,
      "file:file-live",
      "file:file-gone",
      "agentMessage:event-live",
      "agentMessage:event-gone",
      "decision:decision-gone",
    ]);
  });
});

describe("pruneStoredStory", () => {
  it("drops a block that only quoted a gone message", () => {
    expect(Array.map(shown.blocks, ({ id }) => id)).toStrictEqual([
      "person-list",
      "machine-sentences",
      "person-cites-gone",
      "media",
      "run",
      "agent",
    ]);
  });

  it("keeps a person's own words when the quote nested beside them is gone", () => {
    expect(blockOf("person-list")).toMatchObject({
      value: {
        content: {
          content: [
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [{ type: "paragraph", content: [{ text: "My own words stay." }] }],
                },
              ],
            },
          ],
        },
      },
    });
  });

  it("drops machine sentences that cited only gone messages and keeps the rest", () => {
    expect(blockOf("machine-sentences")).toMatchObject({
      value: {
        content: {
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Grace is testing today." }] },
          ],
        },
      },
    });
  });

  it("deletes an unedited machine paragraph emptied of live citations whole, like the purge", () => {
    const paragraphOf = ({ deletable, trailing }: { deletable: boolean; trailing: string }) =>
      pruneStoredStory(
        {
          ...STORED,
          blocks: [
            prose("intro", true, [
              paragraph(
                text("Uncited intro. "),
                text("Kai shipped build 41.", [cite({ keys: [GONE], machine: true, deletable })]),
                text(trailing),
              ),
              paragraph(text("A second paragraph stays.")),
            ]),
          ],
        },
        { liveKeys: LIVE_KEYS, activePeople: HashSet.empty() },
      ).blocks;

    expect(paragraphOf({ deletable: true, trailing: "" })).toMatchObject([
      { content: { content: [{ content: [{ text: "A second paragraph stays." }] }] } },
    ]);
    expect(paragraphOf({ deletable: false, trailing: "" })).toMatchObject([
      {
        content: {
          content: [
            { content: [{ text: "Uncited intro." }] },
            { content: [{ text: "A second paragraph stays." }] },
          ],
        },
      },
    ]);
    expect(paragraphOf({ deletable: true, trailing: " Grace is testing." })).toMatchObject([
      {
        content: {
          content: [
            { content: [{ text: "Uncited intro. " }, { text: "Grace is testing." }] },
            { content: [{ text: "A second paragraph stays." }] },
          ],
        },
      },
    ]);
  });

  it("keeps a person's cited words without their citation", () => {
    expect(blockOf("person-cites-gone")).toMatchObject({
      value: { content: { content: [{ content: [{ type: "text", text: "I said this." }] }] } },
    });
    expect(JSON.stringify(shown)).not.toContain("storyCite");
    expect(JSON.stringify(shown)).not.toContain('"keys"');
  });

  it("drops a deleted file's node and resource, gone run messages and gone agent turns", () => {
    expect(blockOf("media")).toMatchObject({
      value: { content: { content: [{ type: "image", attrs: { id: "file-live" } }] } },
    });
    expect(Object.keys(shown.resources.files)).toStrictEqual(["file-live"]);
    expect(blockOf("run")).toMatchObject({
      value: { messages: [{ id: "message-live", fileIds: ["file-live"] }] },
    });
    expect(blockOf("agent")).toMatchObject({ value: { turns: [{ id: "event-live" }] } });
  });

  it("keeps where it stands while its sources live and hides people who left", () => {
    expect(shown.masthead).toStrictEqual({ ...STORED.masthead, people: [PERSON] });

    const orphaned = pruneStoredStory(STORED, {
      liveKeys: HashSet.empty(),
      activePeople: HashSet.empty(),
    });

    expect(orphaned.masthead).toMatchObject({ whereStands: null, people: [] });
    expect(orphaned.blocks).toStrictEqual([
      expect.objectContaining({ id: "person-list" }),
      expect.objectContaining({ id: "person-cites-gone" }),
    ]);
  });

  it("never returns the evidence it checked", () => {
    expect(Object.keys(shown)).toStrictEqual(["masthead", "blocks", "resources"]);
  });
});
