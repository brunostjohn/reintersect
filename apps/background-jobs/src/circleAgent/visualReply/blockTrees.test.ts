import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import {
  BlockUiDocumentSchema,
  validateBlockUiDocument,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { Effect, Either, Option, Schema } from "effect";
import { blockDraft } from "./blockTrees.ts";
import { scanVisualTags } from "./tags.ts";

const mentions = {
  roster: [{ memberId: "member_2", name: "Theo Park" }],
  askerMemberId: "member_1",
};

const draftOf = (markdown: string) =>
  Option.getOrThrow(
    Option.flatMap(Option.fromNullable(scanVisualTags(markdown)[0]), (tag) =>
      blockDraft(tag, mentions),
    ),
  );

const isValid = (tree: unknown) =>
  Effect.map(
    Effect.either(validateBlockUiDocument(tree)),
    (result) =>
      Either.isRight(result) &&
      Either.isRight(Schema.decodeUnknownEither(BlockUiDocumentSchema)(tree)),
  );

const fallbackText = (fallback: ReadonlyArray<JSONContent>) =>
  fallback.map((node) => plainTextFromContent(node)).join("\n");

describe("blockDraft valid trees", () => {
  it.effect.each([
    [
      "chart",
      '<Chart type="line" title="Errors per hour" summary="Errors climbed from 3 to 40"><Series name="Errors"><Point label="09:00" value={3} /><Point label="10:00" value={40} /></Series></Chart>',
    ],
    [
      "donut",
      '<Chart type="donut" title="Tickets by team" summary="Billing has most tickets"><Series name="Tickets"><Point label="Billing" value={5} /><Point label="Search" value={2} /></Series></Chart>',
    ],
    [
      "stats",
      '<Stats summary="Open work"><Stat label="Open PRs" value={14} delta={-3} goodWhen="down" /><Stat label="Error rate" value={0.12} format="percent" /></Stats>',
    ],
    [
      "facts",
      '<Facts summary="Incident facts"><Fact label="Service">billing-api</Fact><Fact label="First seen">09:12 UTC</Fact></Facts>',
    ],
    [
      "callout",
      '<Callout tone="critical" title="Rotate the key" summary="The old key is exposed">The old key stays valid for a day.</Callout>',
    ],
    [
      "steps",
      '<Steps summary="Rollout"><Step state="done">Ship to staging</Step><Step state="active">Watch errors</Step><Step state="todo">Ship to prod</Step></Steps>',
    ],
    [
      "items",
      '<Items summary="Related links"><Item href="https://example.com/runbook" description="How we roll back">Runbook</Item></Items>',
    ],
  ])("builds a valid %s tree", ([blockType, markdown]) =>
    Effect.gen(function* () {
      const draft = draftOf(markdown);

      expect(draft.blockType).toBe(blockType === "donut" ? "chart" : blockType);
      expect(yield* isValid(draft.tree)).toBe(true);
      expect(draft.fallback).not.toHaveLength(0);
    }),
  );

  it("maps critical callouts to danger and step words to states", () => {
    const callout = draftOf('<Callout tone="critical" summary="Key">Rotate it.</Callout>');
    const steps = draftOf(
      '<Steps summary="Plan"><Step state="done">A</Step><Step state="active">B</Step><Step>C</Step></Steps>',
    );

    expect(callout.tree).toMatchObject({
      content: [{ type: "uiCallout", attrs: { tone: "danger" } }],
    });
    expect(steps.tree).toMatchObject({
      content: [
        {
          type: "uiSteps",
          content: [
            { attrs: { label: "A", state: "done" } },
            { attrs: { label: "B", state: "running" } },
            { attrs: { label: "C", state: "queued" } },
          ],
        },
      ],
    });
  });

  it("titles blocks from the tag or a default", () => {
    expect(
      draftOf('<Facts title="Incident" summary="s"><Fact label="A">b</Fact></Facts>').title,
    ).toBe("Incident");
    expect(draftOf('<Facts summary="s"><Fact label="A">b</Fact></Facts>').title).toBe("Details");
  });

  it("writes roster mentions inside a block as names and scrubs dashes", () => {
    const draft = draftOf(
      '<Facts summary="Owner"><Fact label="Owner"><Mention type="person" id="member_2" /> — on call</Fact></Facts>',
    );

    expect(draft.tree).toMatchObject({
      content: [{ content: [{ content: [{ type: "text", text: "Theo Park, on call" }] }] }],
    });
  });
});

describe("blockDraft fact links", () => {
  it.effect("turns a markdown link in a fact into a link mark under the fact cap", () =>
    Effect.gen(function* () {
      const draft = draftOf(
        [
          '<Facts summary="Incident facts">',
          '<Fact label="Issue">[BadGatewayError: upstream eu-payments timed out](https://sentry.io/organizations/harbor/issues/4821/) (SENTRY-4821, checkout-api)</Fact>',
          "</Facts>",
        ].join("\n"),
      );

      expect(yield* isValid(draft.tree)).toBe(true);
      expect(JSON.stringify(draft.tree)).toContain(
        '"href":"https://sentry.io/organizations/harbor/issues/4821/"',
      );
      expect(JSON.stringify(draft.tree)).not.toContain("](https://");
      expect(fallbackText(draft.fallback)).toContain(
        "Issue: BadGatewayError: upstream eu-payments timed out (SENTRY-4821, checkout-api)",
      );
    }),
  );
});

describe("blockDraft invalid trees fall back to text", () => {
  it.effect.each([
    [
      "no summary",
      '<Facts><Fact label="Service">billing-api</Fact></Facts>',
      "Service: billing-api",
    ],
    [
      "four series",
      `<Chart type="bar" title="Load" summary="Load"><Series name="A"><Point label="x" value={1} /></Series><Series name="B"><Point label="x" value={1} /></Series><Series name="C"><Point label="x" value={1} /></Series><Series name="D"><Point label="x" value={1} /></Series></Chart>`,
      "Load",
    ],
    [
      "a donut with six slices",
      `<Chart type="donut" title="Share" summary="Share"><Series name="S"><Point label="a" value={1} /><Point label="b" value={1} /><Point label="c" value={1} /><Point label="d" value={1} /><Point label="e" value={1} /><Point label="f" value={1} /></Series></Chart>`,
      "a 1, b 1",
    ],
    [
      "seven metrics",
      `<Stats summary="Many">${Array.from({ length: 7 }, (_, index) => `<Stat label="M${index}" value={${index}} />`).join("")}</Stats>`,
      "M6: 6",
    ],
    [
      "a non-numeric stat",
      '<Stats summary="Bad"><Stat label="Cycle time" value="2.1d" /></Stats>',
      "Cycle time: 2.1d",
    ],
    ["an unknown tone", '<Callout tone="loud" summary="Tone">Careful.</Callout>', "Careful."],
    [
      "a non-https item",
      '<Items summary="Links"><Item href="http://example.com">Plain</Item></Items>',
      "Plain",
    ],
  ])("projects %s", ([, markdown, expected]) =>
    Effect.gen(function* () {
      const draft = draftOf(markdown);

      expect(yield* isValid(draft.tree)).toBe(false);
      expect(fallbackText(draft.fallback)).toContain(expected);
    }),
  );

  it("falls back to the summary when the tag shows nothing else", () => {
    expect(fallbackText(draftOf('<Stats summary="Nothing measured yet" />').fallback)).toBe(
      "Nothing measured yet",
    );
  });

  it("links items in the projection when the link is safe", () => {
    const [paragraph] = draftOf(
      '<Items summary="Links"><Item href="https://example.com/a" description="First">A</Item></Items>',
    ).fallback;

    expect(paragraph?.content?.[0]).toEqual({
      type: "text",
      text: "A",
      marks: [{ type: "link", attrs: { href: "https://example.com/a" } }],
    });
  });
});
