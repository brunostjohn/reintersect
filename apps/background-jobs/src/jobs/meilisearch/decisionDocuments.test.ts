import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { loadPostDecisionDocument } from "./decisionDocuments";

const POST_ID = "post-1";
const CREATED_AT = new Date("2026-08-11T09:30:00.000Z");
const DECISION_DOCUMENT = {
  type: "doc",
  content: [
    {
      content: [{ text: "The team rolled the replica back.", type: "text" }],
      type: "paragraph",
    },
    {
      type: "details",
      content: [
        {
          type: "detailsSummary",
          content: [{ text: "Context", type: "text" }],
        },
        {
          type: "detailsContent",
          content: [
            {
              type: "paragraph",
              content: [{ text: "Reads had been failing since Tuesday.", type: "text" }],
            },
          ],
        },
      ],
    },
  ],
};

const DECIDED_EXTRACTION_WITH_ENTITIES = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Fabia" }],
  decision: {
    id: "decision-node-1",
    statement: "Roll the zero replica back to the previous image.",
    sources: [{ messageId: "msg_1", quote: "roll the replica back" }],
    contributors: [],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [
    {
      id: "ent_1",
      name: "Zero replica",
      kind: "system",
      sources: [{ messageId: "msg_1", quote: "the replica stopped serving reads" }],
    },
    {
      id: "ent_2",
      name: "Support",
      kind: "team",
      sources: [{ messageId: "msg_4", quote: "support is fielding the tickets" }],
    },
  ],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
};

const makeDecisionRow = (privateData: unknown, authorKind = "member") => ({
  createdAt: CREATED_AT,
  document: DECISION_DOCUMENT,
  id: "decision-1",
  post: {
    authorId: "member-1",
    author: { kind: authorKind },
    teamId: "team-1",
    team: { orgId: "org-1" },
  },
  postId: POST_ID,
  sourceRun: { privateData },
  summaryText: "The team rolled the replica back to the previous image.",
  titleText: "Roll the zero replica back",
});

const DECISION_DOCUMENT_WITHOUT_ENTITY_NAMES = {
  id: "decision-1",
  orgId: "org-1",
  teamId: "team-1",
  postId: POST_ID,
  author: "member-1",
  circle: "team-1",
  post: POST_ID,
  title: "Roll the zero replica back",
  summary: "The team rolled the replica back to the previous image.",
  context: "Reads had been failing since Tuesday.",
  decidedAt: Math.floor(CREATED_AT.getTime() / 1000),
};

const makePrismaLayer = (privateData: unknown, authorKind = "member") =>
  Layer.succeed(PrismaService, {
    teamMessageBoardPostDecision: {
      findFirst: vi.fn(() => Effect.succeed(makeDecisionRow(privateData, authorKind))),
    },
  } as never);

describe("loadPostDecisionDocument", () => {
  it.effect("indexes entity names alone from the private extraction", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const document = yield* loadPostDecisionDocument(POST_ID);

      expect(document).toEqual(
        Option.some({
          ...DECISION_DOCUMENT_WITHOUT_ENTITY_NAMES,
          entityNames: ["Zero replica", "Support"],
        }),
      );
      expect(db.teamMessageBoardPostDecision.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            sourceRun: { select: { privateData: { select: { extraction: true } } } },
          }),
          where: { currentForPost: { is: { id: POST_ID } } },
        }),
      );
    }).pipe(Effect.provide(makePrismaLayer({ extraction: DECIDED_EXTRACTION_WITH_ENTITIES }))),
  );

  it.effect("indexes an empty entity list when the extraction named nothing", () =>
    Effect.gen(function* () {
      const document = yield* loadPostDecisionDocument(POST_ID);

      expect(document).toEqual(
        Option.some({ ...DECISION_DOCUMENT_WITHOUT_ENTITY_NAMES, entityNames: [] }),
      );
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          extraction: { ...DECIDED_EXTRACTION_WITH_ENTITIES, entities: [] },
        }),
      ),
    ),
  );

  it.effect("indexes a structurally valid extraction without enforcing graph ID invariants", () =>
    Effect.gen(function* () {
      const document = yield* loadPostDecisionDocument(POST_ID);

      expect(document).toEqual(
        Option.some({
          ...DECISION_DOCUMENT_WITHOUT_ENTITY_NAMES,
          entityNames: ["Zero replica", "Support"],
        }),
      );
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          extraction: {
            ...DECIDED_EXTRACTION_WITH_ENTITIES,
            entities: DECIDED_EXTRACTION_WITH_ENTITIES.entities.map((entity) => ({
              ...entity,
              id: "duplicate-entity-id",
            })),
          },
        }),
      ),
    ),
  );

  it.effect("indexes an empty entity list when the run kept no private row", () =>
    Effect.gen(function* () {
      const document = yield* loadPostDecisionDocument(POST_ID);

      expect(document).toEqual(
        Option.some({ ...DECISION_DOCUMENT_WITHOUT_ENTITY_NAMES, entityNames: [] }),
      );
    }).pipe(Effect.provide(makePrismaLayer(null))),
  );

  it.effect("indexes an empty entity list when the private extraction is malformed", () =>
    Effect.gen(function* () {
      const document = yield* loadPostDecisionDocument(POST_ID);

      expect(document).toEqual(
        Option.some({ ...DECISION_DOCUMENT_WITHOUT_ENTITY_NAMES, entityNames: [] }),
      );
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          extraction: { outcome: "decided", entities: [{ name: null }] },
        }),
      ),
    ),
  );

  it.effect("omits the author foreign key when an app authored the conversation", () =>
    Effect.gen(function* () {
      const document = yield* loadPostDecisionDocument(POST_ID);

      expect(Option.map(document, (value) => "author" in value)).toEqual(Option.some(false));
    }).pipe(Effect.provide(makePrismaLayer(null, "app"))),
  );
});
