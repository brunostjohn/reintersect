import type { JSONContent } from "@tiptap/core";
import type { ReplayStep } from "#circleChat/replay/types";
import { describe, expect, it } from "@effect/vitest";
import {
  CORPUS,
  corpusById,
  type FakeStructuringEvent,
  parseTranscript,
} from "@reintersect/chat-structuring";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import {
  getExternalReferenceAttrs,
  getLinkHrefs,
  plainTextFromContent,
} from "@reintersect/tiptap/isomorphic";
import { Array, Either, Match, Option, Order, pipe } from "effect";
import {
  isReplayCircle,
  lastStepAtMs,
  parseReplayArgs,
  REPLAY_EMAIL_DOMAIN,
  replayCircle,
  replayClockMs,
  replayMessageDocument,
  replayPeople,
  replaySteps,
  STRUCTURE_BATCH_WINDOW_MS,
} from "#circleChat/replay/plan";

const script = Option.getOrThrow(corpusById("launch-week-tangle"));
const scriptWithAgent = Option.getOrThrow(corpusById("run-to-done"));

const filed = (atMs: number, messageId: string): FakeStructuringEvent => ({
  kind: "filed",
  atMs,
  messageId,
  conversation: "hero-copy",
  pass: "place",
  provisional: false,
});

const sortedKeys = (keys: ReadonlyArray<string>) => Array.sort(Array.dedupe(keys), Order.string);

const githubKey = (url: string) =>
  pipe(
    Option.fromNullable(parseGithubReferenceUrl(url)),
    Option.flatMap((parsed) =>
      Match.value(parsed).pipe(
        Match.when({ kind: "pull_request" }, ({ number }) => Option.some(`github:pr:${number}`)),
        Match.when({ kind: "issue" }, ({ number }) => Option.some(`github:issue:${number}`)),
        Match.orElse(() => Option.none<string>()),
      ),
    ),
  );

const replayReferenceKeys = (content: JSONContent) =>
  sortedKeys([
    ...Array.map(getExternalReferenceAttrs(content), ({ provider, identifier, url }) =>
      Option.getOrElse(githubKey(url), () => `${provider}:${identifier}`),
    ),
    ...Array.map(getLinkHrefs(content), (href) => `url:${normalizeLinkUrl(href)}`),
  ]);

const stepShape = (steps: ReadonlyArray<ReplayStep>) =>
  steps.map((step) =>
    step.kind === "script"
      ? `${step.atMs}:script:${step.event.kind}`
      : `${step.atMs}:structure:${step.events.length}`,
  );

describe("parseReplayArgs", () => {
  it("defaults to an instant scripted replay", () => {
    expect(parseReplayArgs(["launch-week-tangle"])).toStrictEqual(
      Either.right({
        kind: "run",
        options: {
          scriptId: "launch-week-tangle",
          speed: "instant",
          structurer: "scripted",
          circleSlug: Option.none(),
          fresh: false,
          asPersonId: Option.none(),
          seed: 1,
          deferred: "run",
        },
      }),
    );
  });

  it("reads every flag", () => {
    expect(
      parseReplayArgs([
        "correction-storm",
        "--speed=4x",
        "--structurer=none",
        "--circle=qa-storm",
        "--fresh",
        "--as=ada",
        "--seed=7",
        "--deferred=skip",
      ]),
    ).toStrictEqual(
      Either.right({
        kind: "run",
        options: {
          scriptId: "correction-storm",
          speed: "4x",
          structurer: "none",
          circleSlug: Option.some("qa-storm"),
          fresh: true,
          asPersonId: Option.some("ada"),
          seed: 7,
          deferred: "skip",
        },
      }),
    );
  });

  it("asks for help without a script id or with --help", () => {
    expect(parseReplayArgs([])).toStrictEqual(Either.right({ kind: "help" }));
    expect(parseReplayArgs(["launch-week-tangle", "--help"])).toStrictEqual(
      Either.right({ kind: "help" }),
    );
  });

  it("rejects unknown flags, bad values and extra script ids", () => {
    expect(Either.isLeft(parseReplayArgs(["launch-week-tangle", "--colour=red"]))).toBe(true);
    expect(Either.isLeft(parseReplayArgs(["launch-week-tangle", "--speed=2x"]))).toBe(true);
    expect(Either.isLeft(parseReplayArgs(["launch-week-tangle", "--circle=not a slug"]))).toBe(
      true,
    );
    expect(Either.isLeft(parseReplayArgs(["one", "two"]))).toBe(true);
  });
});

describe("replayPeople", () => {
  it("gives every human a replay member and leaves the agent unmapped", () => {
    const people = Either.getOrThrow(
      replayPeople({ script: scriptWithAgent, asPersonId: Option.none() }),
    );

    expect(people.find(({ personId }) => personId === "ada")?.identity).toStrictEqual({
      kind: "replay",
      email: `ada@${REPLAY_EMAIL_DOMAIN}`,
    });
    expect(people.find(({ personId }) => personId === "reintersect")?.identity).toStrictEqual({
      kind: "agent",
    });
  });

  it("maps --as to the seeded admin", () => {
    const people = Either.getOrThrow(replayPeople({ script, asPersonId: Option.some("kai") }));

    expect(people.find(({ personId }) => personId === "kai")?.identity).toStrictEqual({
      kind: "admin",
    });
    expect(people.filter(({ identity }) => identity.kind === "admin")).toHaveLength(1);
  });

  it("refuses --as for a stranger or the agent", () => {
    expect(Either.isLeft(replayPeople({ script, asPersonId: Option.some("nobody") }))).toBe(true);
    expect(
      Either.isLeft(
        replayPeople({ script: scriptWithAgent, asPersonId: Option.some("reintersect") }),
      ),
    ).toBe(true);
  });
});

describe("replayCircle", () => {
  it("names the circle after the script and tags it as a replay", () => {
    const circle = replayCircle({ script, slug: Option.none() });

    expect(circle).toMatchObject({ slug: "replay-launch-week-tangle", name: script.title });
    expect(isReplayCircle(circle.description)).toBe(true);
    expect(isReplayCircle("Our launch circle")).toBe(false);
    expect(isReplayCircle(null)).toBe(false);
  });

  it("uses the requested slug", () => {
    expect(replayCircle({ script, slug: Option.some("qa-launch") }).slug).toBe("qa-launch");
  });
});

describe("replayClockMs", () => {
  it("shifts an instant replay so its last step lands at now", () => {
    const clockMs = replayClockMs({ speed: "instant", startedAtMs: 1_000_000, lastAtMs: 60_000 });

    expect(clockMs(60_000)).toBe(1_000_000);
    expect(clockMs(0)).toBe(940_000);
    expect(clockMs(30_000) - clockMs(10_000)).toBe(20_000);
  });

  it("paces 1x and 4x replays from the start", () => {
    expect(replayClockMs({ speed: "1x", startedAtMs: 1000, lastAtMs: 60_000 })(8000)).toBe(9000);
    expect(replayClockMs({ speed: "4x", startedAtMs: 1000, lastAtMs: 60_000 })(8000)).toBe(3000);
  });
});

describe("replaySteps", () => {
  it("keeps script events before structuring at the same moment", () => {
    const [first] = script.events;

    if (first === undefined || first.kind !== "message") throw new Error("expected a message");

    const steps = replaySteps({
      script: { ...script, events: [first] },
      structure: [filed(first.atMs, first.id)],
    });

    expect(stepShape(steps)).toStrictEqual([
      `${first.atMs}:script:message`,
      `${first.atMs}:structure:1`,
    ]);
  });

  it("batches structuring inside the window and splits it after a gap or a script event", () => {
    const [first, second] = script.events;

    if (first === undefined || second === undefined) throw new Error("expected two events");

    const steps = replaySteps({
      script: { ...script, events: [first, { ...second, atMs: 10_000 }] },
      structure: [
        filed(1000, "m01"),
        filed(1000 + STRUCTURE_BATCH_WINDOW_MS, "m02"),
        filed(1000 + STRUCTURE_BATCH_WINDOW_MS + 1, "m03"),
        filed(11_000, "m04"),
      ],
    });

    expect(stepShape(steps)).toStrictEqual([
      `${first.atMs}:script:message`,
      "1000:structure:2",
      `${1000 + STRUCTURE_BATCH_WINDOW_MS + 1}:structure:1`,
      "10000:script:message",
      "11000:structure:1",
    ]);
    expect(lastStepAtMs(steps)).toBe(11_000);
  });
});

describe("replayMessageDocument", () => {
  it("turns @names of mapped people into mentions", () => {
    expect(
      replayMessageDocument({
        text: "@Theo did you change the sender name?",
        mentions: [{ name: "Theo", memberId: "member-theo" }],
      }),
    ).toStrictEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            expect.objectContaining({
              type: "mention",
              attrs: expect.objectContaining({ itemType: "person", id: "member-theo" }),
            }),
            { type: "text", text: " did you change the sender name?" },
          ],
        },
      ],
    });
  });

  it("keeps plain text and line breaks without mentions", () => {
    expect(replayMessageDocument({ text: "one\ntwo", mentions: [] })).toStrictEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "one" }] },
        { type: "paragraph", content: [{ type: "text", text: "two" }] },
      ],
    });
  });

  it("turns every reference kind into content the worker reads back as the same key", () => {
    const [message] = Either.getOrThrow(
      parseTranscript({
        transcript:
          "m1 0:01 kai launch | @Theo shipped [ref:github:pr:2084] for [ref:github:issue:77] and [ref:linear:REI-452], notes at [ref:url:https://example.com/docs/webhooks]",
        circleId: "launch",
        people: [{ id: "kai" }, { id: "theo" }],
      }),
    );

    if (message === undefined) throw new Error("expected a message");

    const document = replayMessageDocument({
      text: message.text,
      mentions: [{ name: "Theo", memberId: "member-theo" }],
    });

    expect(document).toStrictEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            expect.objectContaining({
              type: "mention",
              attrs: expect.objectContaining({ itemType: "person", id: "member-theo" }),
            }),
            { type: "text", text: " shipped " },
            {
              type: "externalReference",
              attrs: {
                provider: "github",
                identifier: "acme/launch#2084",
                url: "https://github.com/acme/launch/pull/2084",
                title: null,
              },
            },
            { type: "text", text: " for " },
            {
              type: "externalReference",
              attrs: {
                provider: "github",
                identifier: "acme/launch#77",
                url: "https://github.com/acme/launch/issues/77",
                title: null,
              },
            },
            { type: "text", text: " and " },
            {
              type: "externalReference",
              attrs: {
                provider: "linear",
                identifier: "REI-452",
                url: "https://linear.app/acme/issue/REI-452",
                title: null,
              },
            },
            { type: "text", text: ", notes at " },
            {
              type: "text",
              text: "https://example.com/docs/webhooks",
              marks: [{ type: "link", attrs: { href: "https://example.com/docs/webhooks" } }],
            },
          ],
        },
      ],
    });
    expect(plainTextFromContent(document)).not.toContain("[ref:");
    expect(replayReferenceKeys(document)).toStrictEqual(sortedKeys(message.references));
  });

  it("drops references it can't resolve without leaving the token or a double space", () => {
    const document = replayMessageDocument({
      text: "PR up [ref:jira:ABC-1], deleted\n[ref:github:commit:abc] cache hit\nmoved [ref:x:y] [ref:url:javascript:alert(1)] on",
      mentions: [],
    });

    expect(document).toStrictEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "PR up, deleted" }] },
        { type: "paragraph", content: [{ type: "text", text: "cache hit" }] },
        { type: "paragraph", content: [{ type: "text", text: "moved on" }] },
      ],
    });
    expect(replayReferenceKeys(document)).toStrictEqual([]);
  });

  it("replays launch-week-tangle m78 with its pull request", () => {
    const m78 = script.events.find((event) => event.kind === "message" && event.id === "m78");

    if (m78 === undefined || m78.kind !== "message") throw new Error("expected m78");

    const document = replayMessageDocument({ text: m78.text, mentions: [] });

    expect(plainTextFromContent(document)).toBe(
      "added a deploy check so the from domain can't drift again",
    );
    expect(replayReferenceKeys(document)).toStrictEqual(["github:pr:2084"]);
  });

  it("resolves every corpus reference to the key its transcript names", () => {
    const messages = Array.flatMap(CORPUS, ({ events }) =>
      Array.filterMap(events, (event) =>
        event.kind === "message" ? Option.some(event) : Option.none(),
      ),
    );
    const replayed = Array.map(messages, ({ id, text }) => {
      const document = replayMessageDocument({ text, mentions: [] });

      return {
        id,
        keys: replayReferenceKeys(document),
        raw: plainTextFromContent(document).includes("[ref:"),
      };
    });

    expect(replayed).toStrictEqual(
      Array.map(messages, ({ id, references }) => ({
        id,
        keys: sortedKeys(references),
        raw: false,
      })),
    );
  });
});
