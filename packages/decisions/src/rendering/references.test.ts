import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionConversation,
} from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { decodeProvenanceAttrs } from "@reintersect/tiptap/isomorphic";
import { Effect, Either, Schema } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { prepareDecisionExtraction } from "#extraction/context";
import { DecisionResourceSourceSchema } from "#extraction/nodeSchemas";
import { renderDecisionDocument } from "./document";
import { decisionDocumentBlocks } from "./layout";
import {
  createNativeObjectReferenceResolver,
  createTextObjectReferenceResolver,
} from "./references";

const reference = {
  referenceId: "post-record",
  kind: "post",
  label: "Rollout plan",
  emoji: "🚀",
  contextLabel: "Launch",
  context: null,
} as const;

const resourceReference = {
  referenceId: "linear:issue:REI-482",
  kind: "resource",
  label: "REI-482 · Retry the sync",
  emoji: null,
  provider: "linear",
  identifier: "REI-482",
  url: "https://linear.app/acme/issue/REI-482",
  contextLabel: "Linear issue",
  objectKind: "issue",
  state: "In Progress",
  linkedToPost: true,
  parts: [
    {
      partId: "comment:c1",
      kind: "comment",
      author: "Dana",
      bot: false,
      url: "https://linear.app/acme/issue/REI-482#c1",
      text: "The cursor expires after ninety seconds.",
      truncated: false,
      createdAt: "2026-09-02T10:00:00.000Z",
    },
  ],
  coverage: "complete",
  omittedKinds: [],
  capturedAt: "2026-09-24T10:00:00.000Z",
  unavailableReason: null,
} as const;

const circleReference = {
  referenceId: "circle-record",
  kind: "circle",
  label: "Launch",
  emoji: "🚀",
  contextLabel: null,
  description: null,
} as const;

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-record",
  referenceTime: "2026-09-03T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Launch plan" }],
  members: [{ memberId: "member-record", displayName: "Mara" }],
  references: [reference, circleReference, resourceReference],
  messages: [
    {
      messageId: "message-record",
      kind: "post",
      authorMemberId: "member-record",
      parentMessageId: null,
      createdAt: "2026-09-03T17:00:00.000Z",
      content: [
        { type: "text", text: "Use " },
        { type: "reference", kind: "post", referenceId: reference.referenceId },
        { type: "text", text: "." },
      ],
    },
  ],
} satisfies DecisionConversation;

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: conversation.members,
  decision: {
    id: "decision-record",
    statement: "Use the rollout plan",
    sources: [{ messageId: "message-record", quote: null }],
    contributors: [],
    category: "process",
    impactDomains: [],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const composition = {
  schemaVersion: "1",
  title: "Use the rollout plan",
  summary: [
    { type: "text", text: "Use ", evidence: [{ type: "decision", id: "decision-record" }] },
    { type: "reference", kind: "post", referenceId: reference.referenceId },
    { type: "text", text: " for launch.", evidence: [{ type: "decision", id: "decision-record" }] },
  ],
  context: [],
} satisfies DecisionComposition;

describe("decision object reference rendering", () => {
  it.effect("renders a native post mention at the model-selected sentence position", () =>
    Effect.gen(function* () {
      const document = yield* renderDecisionDocument({ extraction, composition, conversation });
      const serialized = JSON.stringify(document);

      expect(serialized).toContain(
        JSON.stringify({
          itemType: "post",
          id: "post-record",
          text: "Rollout plan",
          emoji: "🚀",
          contextLabel: "Launch",
        }),
      );
    }),
  );

  it("renders deterministic text when interactivity is unavailable", () => {
    expect(createTextObjectReferenceResolver().render(reference)).toEqual({
      type: "text",
      text: "@Rollout plan",
    });
    expect(createNativeObjectReferenceResolver().render(reference)).toEqual({
      type: "mention",
      attrs: {
        itemType: "post",
        id: "post-record",
        text: "Rollout plan",
        emoji: "🚀",
        contextLabel: "Launch",
      },
    });
  });

  it.effect("separates adjacent inline references", () =>
    Effect.gen(function* () {
      const document = yield* renderDecisionDocument({
        extraction,
        conversation,
        composition: {
          ...composition,
          summary: [
            {
              type: "text",
              text: "Use ",
              evidence: [{ type: "decision", id: "decision-record" }],
            },
            { type: "reference", kind: "post", referenceId: reference.referenceId },
            {
              type: "reference",
              kind: "circle",
              referenceId: circleReference.referenceId,
            },
            {
              type: "text",
              text: ".",
              evidence: [{ type: "decision", id: "decision-record" }],
            },
          ],
        },
      });

      expect(document.content?.[0]?.content?.[2]).toEqual({ type: "text", text: " " });
    }),
  );
});

describe("decision resource reference rendering", () => {
  it("renders a native external reference chip and a plain label without interactivity", () => {
    expect(createNativeObjectReferenceResolver().render(resourceReference)).toEqual({
      type: "externalReference",
      attrs: {
        provider: "linear",
        identifier: "REI-482",
        url: "https://linear.app/acme/issue/REI-482",
        title: "REI-482 · Retry the sync",
      },
    });
    expect(createTextObjectReferenceResolver().render(resourceReference)).toEqual({
      type: "text",
      text: "@REI-482 · Retry the sync",
    });
  });
});

describe("resource provenance marks", () => {
  it.effect(
    "carries long web references through projection, source decoding, and rendered citations",
    () =>
      Effect.gen(function* () {
        const url = `https://example.com/articles/${"guide".repeat(60)}`;
        const web = {
          ...resourceReference,
          provider: "web",
          objectKind: "page",
          referenceId: `web:${url}`,
          identifier: url,
          url,
          parts: [{ ...resourceReference.parts[0], partId: "body:v3", kind: "body", url }],
        } as const;
        const cited = {
          ...conversation,
          references: [...conversation.references, web],
          messages: [
            {
              ...conversation.messages[0],
              content: [
                ...conversation.messages[0].content,
                {
                  type: "reference",
                  kind: "resource",
                  referenceId: web.referenceId,
                },
              ],
            },
          ],
        } satisfies DecisionConversation;
        const prepared = yield* prepareDecisionConversation(cited);
        const projected = prepareDecisionExtraction(prepared).modelInput.references;
        const source = yield* Schema.decodeUnknown(DecisionResourceSourceSchema)({
          referenceId: web.referenceId,
          partId: "body:v3",
          quote: "expires after ninety seconds",
        });

        expect(projected).toContainEqual(
          expect.objectContaining({
            provider: "web",
            objectKind: "page",
            parts: [expect.objectContaining({ partId: "body:v3" })],
          }),
        );

        const document = yield* renderDecisionDocument({
          conversation: cited,
          extraction: {
            ...extraction,
            evidence: [
              {
                id: "evidence-record",
                kind: "incident",
                contributors: [],
                statement: web.parts[0].text,
                sources: [source],
              },
            ],
            decision: { ...extraction.decision, evidenceIds: ["evidence-record"] },
          },
          composition: {
            ...composition,
            context: [
              {
                title: "Why the sync fails",
                content: [
                  {
                    type: "text",
                    text: web.parts[0].text,
                    evidence: [{ type: "evidence", id: "evidence-record" }],
                  },
                  { type: "reference", kind: "resource", referenceId: web.referenceId },
                ],
              },
            ],
          },
        });
        const paragraph = decisionDocumentBlocks(document).context.find(
          (node) => node.type === "paragraph",
        );
        const attrs = paragraph?.content?.[0]?.marks?.find(
          (mark) => mark.type === "provenance",
        )?.attrs;
        const decoded = Either.getOrThrow(decodeProvenanceAttrs(attrs));

        expect(decoded.sources).toContainEqual(
          expect.objectContaining({
            provider: "web",
            ref: web.referenceId,
            url,
            quote: source.quote,
            excerpt: web.parts[0].text,
            part: expect.objectContaining({ partId: "body:v3", kind: "body" }),
          }),
        );
        expect(paragraph?.content).toContainEqual({
          type: "externalReference",
          attrs: {
            provider: "web",
            identifier: url,
            url,
            title: web.label,
          },
        });
      }),
  );

  it.effect("cites a resource part with its locator and the message that shared it", () =>
    Effect.gen(function* () {
      const cited = {
        ...conversation,
        messages: [
          {
            ...conversation.messages[0],
            content: [
              ...conversation.messages[0].content,
              { type: "text", text: " See " },
              { type: "reference", kind: "resource", referenceId: resourceReference.referenceId },
            ],
          },
        ],
      } satisfies DecisionConversation;
      const document = yield* renderDecisionDocument({
        conversation: cited,
        extraction: {
          ...extraction,
          evidence: [
            {
              id: "evidence-record",
              kind: "incident",
              statement: "The cursor expires after ninety seconds.",
              contributors: [],
              sources: [
                {
                  referenceId: resourceReference.referenceId,
                  partId: "comment:c1",
                  quote: "expires after ninety seconds",
                },
              ],
            },
          ],
          decision: { ...extraction.decision, evidenceIds: ["evidence-record"] },
        },
        composition: {
          ...composition,
          context: [
            {
              title: "Why the sync fails",
              content: [
                {
                  type: "text",
                  text: "The cursor expires after ninety seconds.",
                  evidence: [{ type: "evidence", id: "evidence-record" }],
                },
              ],
            },
          ],
        },
      });

      expect(JSON.stringify(document)).toContain(
        JSON.stringify({
          kind: "resource",
          provider: "linear",
          ref: "linear:issue:REI-482",
          label: "REI-482 · Retry the sync",
          url: "https://linear.app/acme/issue/REI-482",
          part: {
            partId: "comment:c1",
            kind: "comment",
            url: "https://linear.app/acme/issue/REI-482#c1",
            author: "Dana",
            bot: false,
          },
          quote: "expires after ninety seconds",
          excerpt: "The cursor expires after ninety seconds.",
          via: { kind: "post", ref: "message-record" },
        }),
      );
    }),
  );
});

describe("resource segments in composed prose", () => {
  it.effect("renders a native external reference chip at the model-selected position", () =>
    Effect.gen(function* () {
      const document = yield* renderDecisionDocument({
        extraction,
        conversation,
        composition: {
          ...composition,
          summary: [
            {
              type: "text",
              text: "Ship ",
              evidence: [{ type: "decision", id: "decision-record" }],
            },
            { type: "reference", kind: "resource", referenceId: resourceReference.referenceId },
            {
              type: "text",
              text: " before the freeze.",
              evidence: [{ type: "decision", id: "decision-record" }],
            },
          ],
        },
      });

      expect(JSON.stringify(document)).toContain(
        JSON.stringify({
          type: "externalReference",
          attrs: {
            provider: "linear",
            identifier: "REI-482",
            url: "https://linear.app/acme/issue/REI-482",
            title: "REI-482 · Retry the sync",
          },
        }),
      );
    }),
  );
});
