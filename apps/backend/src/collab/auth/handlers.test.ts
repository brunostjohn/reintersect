import type { StoryReaderSignature } from "#collab/auth/access";
import type { EnsureViewCommand, SubmitWriteCommand } from "#collab/ownership/ownerRpc";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { circleStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { STORY_REQUIRED_EDITOR_GUARDS } from "@reintersect/tiptap/isomorphic/story/attrs";
import { ConfigProvider, Effect, Either, Exit, Layer, Option, Redacted } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { STORY_GATE_WRITE_PREFIX } from "#collab/auth/gateCommand";
import { StoriesCollabRPCLive } from "#collab/auth/handlers";
import { StoriesCollabRPC, StoryGateRefusedError } from "#collab/auth/rpc";
import { verifyStoryCollabTicket } from "#collab/auth/ticket";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { StoryOwnerRouter } from "#collab/ownership/router";
import {
  StoryClientOutdatedError,
  StoryLeakRefusedError,
  StoryNotFoundError,
  StoryOwnerUnavailableError,
} from "#collab/types";
import { CurrentOrgAndMember } from "#middleware/org/definition";

const SECRET = "collab-ticket-secret";
const STORY = "story1";
const SIG = "readerSigHashAaaaaaaaa";
const ROOM = `story/${STORY}/v/${SIG}@4`;
const TEAM = circleStoryGate("team1");
const OTHER_TEAM = circleStoryGate("team2");
const MEMBER = { id: "alice", organizationId: "org1", userId: "user-alice" };
const ANCHOR = { exact: "Budget is tight", prefix: "", suffix: ".", start: 0 };
const BUDGET_RANGE = {
  blockId: "b3",
  exact: "Budget is tight",
  prefix: "",
  suffix: ". Ship it.",
  start: 0,
};

const paragraph = (blockId: string, text: string) => ({
  type: "paragraph",
  attrs: { blockId },
  content: [{ type: "text", text }],
});

const SECTION_DOC = {
  type: "doc",
  content: [
    { type: "storyTitle", content: [{ type: "text", text: "Launch" }] },
    paragraph("b1", "Public"),
    paragraph("b3", "Budget is tight. Ship it."),
    paragraph("b4", "Go now. Go now."),
    {
      type: "paragraph",
      attrs: { blockId: "b5" },
      content: [
        { type: "text", text: "Open plan " },
        { type: "hiddenInline", attrs: { id: "anchorInline1Aaaaaaaaa" } },
      ],
    },
    {
      type: "privateSection",
      attrs: { blockId: "s1", gate: TEAM },
      content: [paragraph("b2", "Secret")],
    },
  ],
};

const PUBLIC_VIEW_DOC = {
  ...SECTION_DOC,
  content: [
    ...SECTION_DOC.content.slice(0, -1),
    { type: "hiddenBlock", attrs: { id: "anchorBlock1Aaaaaaaaaa" } },
  ],
};

type WriteOutcome = "applied" | "gateViolation" | "blockChanged";

interface Harness {
  readonly readable: boolean;
  readonly docMissing: boolean;
  readonly signature: StoryReaderSignature;
  readonly passable: ReadonlyArray<StoryGate>;
  readonly owned: boolean;
  readonly draining: boolean;
  readonly ownerUnavailable: boolean;
  readonly readUnavailable: boolean;
  readonly viewDoc: unknown;
  readonly persistedBase: unknown;
  readonly persistedCoreSeq: number | null;
  readonly docUpdateSeq: number;
  readonly writeOutcome: WriteOutcome;
  readonly analyticsFails: boolean;
}

interface Captured {
  readonly event: string;
  readonly properties: unknown;
}

interface Recorded {
  readonly ensured: Array<EnsureViewCommand>;
  readonly writes: Array<SubmitWriteCommand>;
  readonly reads: Array<unknown>;
  readonly steers: Array<unknown>;
  readonly prepared: Array<string>;
  readonly invalidated: Array<string>;
  readonly captured: Array<Captured>;
}

const HARNESS: Harness = {
  readable: true,
  docMissing: false,
  signature: { gates: [TEAM], sigHash: SIG },
  passable: [TEAM],
  owned: true,
  draining: false,
  ownerUnavailable: false,
  readUnavailable: false,
  viewDoc: SECTION_DOC,
  persistedBase: null,
  persistedCoreSeq: 7,
  docUpdateSeq: 7,
  writeOutcome: "applied",
  analyticsFails: false,
};

const recording = (): Recorded => ({
  ensured: [],
  writes: [],
  reads: [],
  steers: [],
  prepared: [],
  invalidated: [],
  captured: [],
});

const writeResult = (outcome: WriteOutcome) =>
  outcome === "applied"
    ? { _tag: "applied", opIndex: 0, blockIds: [], before: [], after: [], inverse: [] }
    : { _tag: "rejected", opIndex: 0, reason: outcome };

const servicesLayer = (overrides: Partial<Harness>, recorded: Recorded) => {
  const harness = { ...HARNESS, ...overrides };
  const notFound = Effect.fail(new StoryNotFoundError({ storyId: STORY }));
  const signature = () =>
    Effect.suspend(() => {
      const missing = harness.docMissing && recorded.prepared.length === 0;

      return harness.readable && !missing ? Effect.succeed(harness.signature) : notFound;
    });
  const read = (request: unknown) =>
    Effect.sync(() => {
      recorded.reads.push(request);

      return { doc: harness.viewDoc, blocks: [], coreSeq: harness.docUpdateSeq };
    });
  const persistedRow = {
    base: harness.persistedBase,
    coreSeq: harness.persistedCoreSeq,
    doc: { updateSeq: harness.docUpdateSeq },
  };
  const capture = (event: string, properties: unknown) =>
    harness.analyticsFails
      ? Effect.fail("analytics down")
      : Effect.sync(() => {
          recorded.captured.push({ event, properties });
        });

  return Layer.mergeAll(
    Layer.succeed(StoryAccess, {
      canOpen: () => (harness.readable ? Effect.succeed({ story: { id: STORY } }) : notFound),
      signature,
      passesGate: ({ gate }: { readonly gate: StoryGate }) =>
        Effect.succeed(harness.passable.includes(gate)),
      invalidateStory: (storyId: string) => Effect.sync(() => recorded.invalidated.push(storyId)),
    } as never),
    Layer.succeed(StoryOwnerRegistry, {
      owned: () => Effect.succeed(harness.owned ? Option.some({ read }) : Option.none()),
      draining: Effect.succeed(harness.draining),
    } as never),
    Layer.succeed(StoryOwnerRouter, {
      ensureView: (_storyId: string, command: EnsureViewCommand) =>
        harness.ownerUnavailable
          ? Effect.fail(new StoryOwnerUnavailableError({ storyId: STORY, reason: "timeout" }))
          : Effect.sync(() => {
              recorded.ensured.push(command);

              return { room: ROOM, epoch: 4 };
            }),
      submitWrite: (_storyId: string, command: SubmitWriteCommand) =>
        Effect.sync(() => {
          recorded.writes.push(command);

          return { coreSeq: 2, results: [writeResult(harness.writeOutcome)] };
        }),
      readStory: (_storyId: string, command: { readonly request: unknown }) =>
        harness.readUnavailable
          ? Effect.fail(new StoryOwnerUnavailableError({ storyId: STORY, reason: "unreachable" }))
          : read(command.request),
    } as never),
    Layer.succeed(PrismaService, {
      storyView: {
        findUnique: () => Effect.succeed(harness.persistedBase === null ? null : persistedRow),
      },
      storyDoc: {
        upsert: (args: { readonly where: { readonly storyId: string } }) =>
          Effect.sync(() => {
            recorded.prepared.push(args.where.storyId);

            return { storyId: args.where.storyId, secretSalt: "salt" };
          }),
      },
      storySteer: {
        createMany: (args: unknown) =>
          Effect.sync(() => {
            recorded.steers.push(args);

            return { count: 1 };
          }),
      },
      storyReaction: { findMany: () => Effect.succeed([]) },
      storyAgentRun: { findMany: () => Effect.succeed([]) },
      publicLink: { findMany: () => Effect.succeed([]) },
    } as never),
    BackgroundJobsTestLayer,
    Layer.succeed(AnalyticsService, { sessionFromAuth: () => ({ capture }) } as never),
    Layer.succeed(CurrentOrgAndMember, {
      member: { id: MEMBER.id, userId: MEMBER.userId, organizationId: MEMBER.organizationId },
      org: { id: MEMBER.organizationId, name: "Reintersect" },
      user: { id: MEMBER.userId },
    } as never),
    StoryCollabSchema.Default,
  );
};

const withSecret = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["STORY_COLLAB_TICKET_SECRET", SECRET]])),
);

const withoutSecret = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const handler = <K extends Parameters<typeof StoriesCollabRPC.accessHandler>[0]>(tag: K) =>
  StoriesCollabRPC.accessHandler(tag).pipe(Effect.provide(StoriesCollabRPCLive));

const editorFor = (fingerprint: string) => ({
  schemaFingerprint: fingerprint,
  editorGuards: STORY_REQUIRED_EDITOR_GUARDS,
});

const unavailable = Exit.fail(
  new StoryOwnerUnavailableError({ storyId: STORY, reason: "unreachable" }),
);

const refused = (reason: StoryGateRefusedError["reason"]) =>
  Exit.fail(new StoryGateRefusedError({ storyId: STORY, reason }));

interface NarrowTarget {
  readonly blockIds?: ReadonlyArray<string>;
  readonly ranges?: ReadonlyArray<{ readonly blockId: string; readonly anchor: typeof ANCHOR }>;
  readonly gate?: StoryGate;
}

const narrow = (target: NarrowTarget) => ({
  storyId: STORY,
  command: {
    _tag: "narrow" as const,
    writeId: "w-narrow",
    blockIds: target.blockIds ?? [],
    ranges: target.ranges ?? [],
    gate: target.gate ?? TEAM,
  },
});

describe("StoryCollabTicket", () => {
  it.scoped("mints a ticket for an editor with every required guard, extras allowed", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const ticket = yield* handler("StoryCollabTicket");

      const minted = yield* ticket(
        {
          storyId: STORY,
          schemaFingerprint: fingerprint,
          editorGuards: [
            "storyGateBoundaryGuard@1",
            "laterGuard@2",
            "hiddenAnchors@1",
            "hiddenAnchors@1",
          ],
        },
        Headers.empty,
      );
      const claims = verifyStoryCollabTicket({
        secret: Redacted.make(SECRET),
        token: minted.token,
        now: 0,
      });

      expect(minted.room).toBe(ROOM);
      expect(recorded.ensured).toEqual([
        { _tag: "EnsureView", signature: { gates: [TEAM], sigHash: SIG } },
      ]);
      expect(claims).toEqual(
        Either.right({
          storyId: STORY,
          memberId: MEMBER.id,
          organizationId: MEMBER.organizationId,
          userId: MEMBER.userId,
          room: ROOM,
          expiresAt: minted.expiresAt,
          schemaFingerprint: fingerprint,
        }),
      );
    }).pipe(withSecret, Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("refuses an outdated schema fingerprint or an editor without the guards", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const ticket = yield* handler("StoryCollabTicket");

      const outdated = yield* Effect.exit(
        ticket({ storyId: STORY, ...editorFor("old-fingerprint") }, Headers.empty),
      );
      const unguarded = yield* Effect.exit(
        ticket(
          { storyId: STORY, schemaFingerprint: fingerprint, editorGuards: ["hiddenAnchors@1"] },
          Headers.empty,
        ),
      );

      expect(outdated).toEqual(Exit.fail(new StoryClientOutdatedError({ storyId: STORY })));
      expect(unguarded).toEqual(Exit.fail(new StoryClientOutdatedError({ storyId: STORY })));
      expect(recorded.ensured).toEqual([]);
    }).pipe(withSecret, Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("answers an unreadable story exactly like a missing one, even for old editors", () =>
    Effect.gen(function* () {
      const ticket = yield* handler("StoryCollabTicket");

      const exit = yield* Effect.exit(
        ticket({ storyId: STORY, ...editorFor("old-fingerprint") }, Headers.empty),
      );

      expect(exit).toEqual(Exit.fail(new StoryNotFoundError({ storyId: STORY })));
    }).pipe(withSecret, Effect.provide(servicesLayer({ readable: false }, recording()))),
  );

  it.scoped("prepares a missing story document before computing the signature", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const ticket = yield* handler("StoryCollabTicket");

      const minted = yield* ticket({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty);

      expect(minted.room).toBe(ROOM);
      expect(recorded.prepared).toEqual([STORY]);
      expect(recorded.invalidated).toEqual([STORY]);
    }).pipe(withSecret, Effect.provide(servicesLayer({ docMissing: true }, recorded)));
  });

  it.scoped("is unavailable while this replica drains", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const ticket = yield* handler("StoryCollabTicket");

      const exit = yield* Effect.exit(
        ticket({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty),
      );

      expect(exit).toEqual(unavailable);
      expect(recorded.ensured).toEqual([]);
    }).pipe(withSecret, Effect.provide(servicesLayer({ draining: true }, recorded)));
  });

  it.scoped("is unavailable, never a defect, without a ticket secret", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const ticket = yield* handler("StoryCollabTicket");

      const exit = yield* Effect.exit(
        ticket({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty),
      );

      expect(exit).toEqual(unavailable);
      expect(recorded.ensured).toEqual([]);
    }).pipe(withoutSecret, Effect.provide(servicesLayer({}, recorded)));
  });
});

describe("StoryViewSnapshot", () => {
  it.scoped("serves the owner's projection for the reader with a fresh ticket", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint, schema } = yield* StoryCollabSchema;
      const snapshot = yield* handler("StoryViewSnapshot");

      const served = yield* snapshot({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty);

      expect(served.doc).toEqual(schema.nodeFromJSON(SECTION_DOC).toJSON());
      expect(served.room).toBe(ROOM);
      expect(served.token).not.toBeNull();
      expect(recorded.reads).toEqual([{ gates: [TEAM] }]);
    }).pipe(withSecret, Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("refuses a snapshot that would show a gate the reader doesn't pass", () =>
    Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const snapshot = yield* handler("StoryViewSnapshot");

      const exit = yield* Effect.exit(
        snapshot({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty),
      );

      expect(exit).toEqual(
        Exit.fail(new StoryLeakRefusedError({ storyId: STORY, sigHash: "publicSigHashAaaaaaaaa" })),
      );
    }).pipe(
      withSecret,
      Effect.provide(
        servicesLayer({ signature: { gates: [], sigHash: "publicSigHashAaaaaaaaa" } }, recording()),
      ),
    ),
  );

  it.scoped(
    "serves the persisted view off the owner only while it matches the story's latest update",
    () => {
      const recorded = recording();

      return Effect.gen(function* () {
        const { fingerprint, schema } = yield* StoryCollabSchema;
        const persisted = yield* handler("StoryViewSnapshot").pipe(
          Effect.provide(servicesLayer({ owned: false, persistedBase: SECTION_DOC }, recorded)),
        );
        const asked = yield* handler("StoryViewSnapshot").pipe(
          Effect.provide(servicesLayer({ owned: false }, recorded)),
        );

        const fromRow = yield* persisted(
          { storyId: STORY, ...editorFor(fingerprint) },
          Headers.empty,
        );

        expect(fromRow.doc).toEqual(schema.nodeFromJSON(SECTION_DOC).toJSON());
        expect(recorded.reads).toEqual([]);

        yield* asked({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty);

        expect(recorded.reads).toEqual([{ gates: [TEAM] }]);
      }).pipe(withSecret, Effect.provide(StoryCollabSchema.Default));
    },
  );

  it.scoped(
    "asks the owner instead of serving a persisted view older than the latest update",
    () => {
      const recorded = recording();
      const narrowedSince = {
        owned: false,
        persistedBase: SECTION_DOC,
        viewDoc: PUBLIC_VIEW_DOC,
        signature: { gates: [], sigHash: "publicSigHashAaaaaaaaa" },
      };

      return Effect.gen(function* () {
        const { fingerprint, schema } = yield* StoryCollabSchema;
        const behind = yield* handler("StoryViewSnapshot").pipe(
          Effect.provide(servicesLayer({ ...narrowedSince, persistedCoreSeq: 6 }, recorded)),
        );
        const unstamped = yield* handler("StoryViewSnapshot").pipe(
          Effect.provide(servicesLayer({ ...narrowedSince, persistedCoreSeq: null }, recorded)),
        );

        const first = yield* behind({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty);
        const second = yield* unstamped(
          { storyId: STORY, ...editorFor(fingerprint) },
          Headers.empty,
        );

        expect(first.doc).toEqual(schema.nodeFromJSON(PUBLIC_VIEW_DOC).toJSON());
        expect(second.doc).toEqual(schema.nodeFromJSON(PUBLIC_VIEW_DOC).toJSON());
        expect(recorded.reads).toEqual([{ gates: [] }, { gates: [] }]);
      }).pipe(withSecret, Effect.provide(StoryCollabSchema.Default));
    },
  );

  it.scoped("fails closed when the persisted view is stale and the owner is unreachable", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const snapshot = yield* handler("StoryViewSnapshot");

      const exit = yield* Effect.exit(
        snapshot({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty),
      );

      expect(exit).toEqual(unavailable);
    }).pipe(
      withSecret,
      Effect.provide(
        servicesLayer(
          {
            owned: false,
            persistedBase: SECTION_DOC,
            persistedCoreSeq: 6,
            readUnavailable: true,
          },
          recorded,
        ),
      ),
    );
  });

  it.scoped("still renders read-only for an outdated editor or an unreachable owner", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint } = yield* StoryCollabSchema;
      const outdated = yield* handler("StoryViewSnapshot").pipe(
        Effect.provide(servicesLayer({}, recorded)),
      );
      const unreachable = yield* handler("StoryViewSnapshot").pipe(
        Effect.provide(servicesLayer({ ownerUnavailable: true }, recorded)),
      );

      const old = yield* outdated({ storyId: STORY, ...editorFor("old") }, Headers.empty);
      const down = yield* unreachable({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty);

      expect([old.room, old.token, down.room, down.token]).toEqual([null, null, null, null]);
      expect(recorded.ensured).toEqual([]);
    }).pipe(withSecret, Effect.provide(StoryCollabSchema.Default));
  });

  it.scoped("still renders read-only without a ticket secret", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const { fingerprint, schema } = yield* StoryCollabSchema;
      const snapshot = yield* handler("StoryViewSnapshot");

      const served = yield* snapshot({ storyId: STORY, ...editorFor(fingerprint) }, Headers.empty);

      expect(served.doc).toEqual(schema.nodeFromJSON(SECTION_DOC).toJSON());
      expect([served.room, served.token]).toEqual([null, null]);
      expect(recorded.ensured).toEqual([]);
    }).pipe(withoutSecret, Effect.provide(servicesLayer({}, recorded)));
  });
});

describe("StoryGateCommand", () => {
  it.scoped(
    "narrows blocks and passages through one gateContent write with run-relative ranges",
    () => {
      const recorded = recording();

      return Effect.gen(function* () {
        const command = yield* handler("StoryGateCommand");

        const result = yield* command(
          {
            storyId: STORY,
            command: {
              _tag: "narrow",
              writeId: "make-private-1",
              blockIds: ["b1"],
              ranges: [{ blockId: "b3", anchor: ANCHOR }],
              gate: TEAM,
            },
          },
          Headers.empty,
        );

        expect(result).toEqual({ applied: true });
        expect(recorded.reads).toEqual([{ gates: [TEAM] }]);
        expect(recorded.writes).toEqual([
          {
            _tag: "SubmitWrite",
            request: {
              origin: {
                kind: "agent",
                writeId: `${STORY_GATE_WRITE_PREFIX}${MEMBER.id}:make-private-1`,
                passGate: null,
                revisionId: null,
                steerId: null,
                requestedByMemberId: MEMBER.id,
              },
              ops: [
                {
                  _tag: "gateContent",
                  blockIds: ["b1"],
                  ranges: [BUDGET_RANGE],
                  gate: TEAM,
                },
              ],
              durability: "persisted",
            },
          },
        ]);
        expect(recorded.steers).toEqual([
          {
            data: [
              {
                organizationId: MEMBER.organizationId,
                storyId: STORY,
                memberId: MEMBER.id,
                gateKey: TEAM,
                kind: "gateChanged",
                blockId: "b1",
              },
              {
                organizationId: MEMBER.organizationId,
                storyId: STORY,
                memberId: MEMBER.id,
                gateKey: TEAM,
                kind: "gateChanged",
                blockId: "b3",
                anchor: BUDGET_RANGE,
              },
            ],
          },
        ]);
        expect(recorded.captured).toEqual([
          {
            event: "story_content_narrowed",
            properties: {
              story_id: STORY,
              gate_kind: "circle",
              block_count: 1,
              range_count: 1,
              $insert_id: `${STORY_GATE_WRITE_PREFIX}${MEMBER.id}:make-private-1`,
            },
          },
        ]);
      }).pipe(Effect.provide(servicesLayer({}, recorded)));
    },
  );

  it.scoped("narrows to a gate the story doesn't use yet when the member passes it", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const result = yield* command(narrow({ blockIds: ["b1"], gate: OTHER_TEAM }), Headers.empty);

      expect(result).toEqual({ applied: true });
      expect(recorded.writes.map(({ request }) => request.ops)).toEqual([
        [{ _tag: "gateContent", blockIds: ["b1"], ranges: [], gate: OTHER_TEAM }],
      ]);
    }).pipe(Effect.provide(servicesLayer({ passable: [TEAM, OTHER_TEAM] }, recorded)));
  });

  it.scoped("refuses a new gate the member doesn't pass, even when widening", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const notMember = yield* Effect.exit(
        command(narrow({ blockIds: ["b1"], gate: circleStoryGate("team3") }), Headers.empty),
      );
      const widenUnseen = yield* Effect.exit(
        command(
          {
            storyId: STORY,
            command: {
              _tag: "widen",
              writeId: "w-widen",
              blockIds: ["b1"],
              ranges: [],
              gate: OTHER_TEAM,
              confirmed: true,
            },
          },
          Headers.empty,
        ),
      );

      expect([notMember, widenUnseen]).toEqual([
        refused("gateNotPassed"),
        refused("gateNotPassed"),
      ]);
      expect(recorded.writes).toEqual([]);
    }).pipe(Effect.provide(servicesLayer({ passable: [TEAM, OTHER_TEAM] }, recorded)));
  });

  it.scoped("refuses blocks and passages outside the member's own view", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const exits = yield* Effect.forEach(
        [
          narrow({ blockIds: ["s1"] }),
          narrow({ blockIds: ["b2"] }),
          narrow({ blockIds: ["b5"] }),
          narrow({ ranges: [{ blockId: "b2", anchor: { ...ANCHOR, exact: "Secret" } }] }),
          narrow({ blockIds: ["missing"] }),
        ],
        (payload) => Effect.exit(command(payload, Headers.empty)),
      );

      expect(exits).toEqual([
        refused("targetHidden"),
        refused("targetHidden"),
        refused("targetHidden"),
        refused("targetHidden"),
        refused("targetHidden"),
      ]);
      expect(recorded.writes).toEqual([]);
    }).pipe(
      Effect.provide(
        servicesLayer(
          { viewDoc: PUBLIC_VIEW_DOC, signature: { gates: [], sigHash: SIG } },
          recorded,
        ),
      ),
    );
  });

  it.scoped("gates a visible passage in a block that also holds hidden text", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const result = yield* command(
        narrow({
          ranges: [
            { blockId: "b5", anchor: { exact: "Open", prefix: "", suffix: " plan ", start: 0 } },
          ],
        }),
        Headers.empty,
      );

      expect(result).toEqual({ applied: true });
      expect(recorded.writes.map(({ request }) => request.ops)).toEqual([
        [
          {
            _tag: "gateContent",
            blockIds: [],
            ranges: [{ blockId: "b5", exact: "Open", prefix: "", suffix: " plan ", start: 0 }],
            gate: TEAM,
          },
        ],
      ]);
    }).pipe(Effect.provide(servicesLayer({ viewDoc: PUBLIC_VIEW_DOC }, recorded)));
  });

  it.scoped("converts a later passage to an anchor the core resolves by its own offset", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      yield* command(
        narrow({
          ranges: [
            { blockId: "b4", anchor: { exact: "Go now.", prefix: "", suffix: "", start: 8 } },
          ],
        }),
        Headers.empty,
      );

      expect(recorded.writes.map(({ request }) => request.ops)).toEqual([
        [
          {
            _tag: "gateContent",
            blockIds: [],
            ranges: [{ blockId: "b4", exact: "Go now.", prefix: "Go now. ", suffix: "", start: 8 }],
            gate: TEAM,
          },
        ],
      ]);
    }).pipe(Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("refuses a passage the member's view can't resolve to one place", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const ambiguous = yield* Effect.exit(
        command(
          narrow({
            ranges: [
              { blockId: "b4", anchor: { exact: "Go now.", prefix: "", suffix: "", start: 3 } },
            ],
          }),
          Headers.empty,
        ),
      );
      const absent = yield* Effect.exit(
        command(
          narrow({ ranges: [{ blockId: "b3", anchor: { ...ANCHOR, exact: "Nowhere" } }] }),
          Headers.empty,
        ),
      );

      expect([ambiguous, absent]).toEqual([refused("rangeAmbiguous"), refused("rangeAmbiguous")]);
      expect(recorded.writes).toEqual([]);
    }).pipe(Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("refuses, never reports applied, when the op finds a gate conflict", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const exit = yield* Effect.exit(command(narrow({ blockIds: ["b1"] }), Headers.empty));

      expect(exit).toEqual(refused("gateViolation"));
      expect(recorded.steers).toEqual([]);
      expect(recorded.captured).toEqual([]);
    }).pipe(Effect.provide(servicesLayer({ writeOutcome: "gateViolation" }, recorded)));
  });

  it.scoped("reports any other rejected write as not applied and records nothing", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const result = yield* command(narrow({ blockIds: ["b1"] }), Headers.empty);

      expect(result).toEqual({ applied: false });
      expect(recorded.steers).toEqual([]);
      expect(recorded.captured).toEqual([]);
    }).pipe(Effect.provide(servicesLayer({ writeOutcome: "blockChanged" }, recorded)));
  });

  it.scoped("keeps an applied change applied when analytics fails", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const result = yield* command(narrow({ blockIds: ["b1"] }), Headers.empty);

      expect(result).toEqual({ applied: true });
      expect(recorded.steers).toHaveLength(1);
    }).pipe(Effect.provide(servicesLayer({ analyticsFails: true }, recorded)));
  });

  it.scoped(
    "shows confirmed passages to everyone through one persisted ungateContent write",
    () => {
      const recorded = recording();

      return Effect.gen(function* () {
        const command = yield* handler("StoryGateCommand");

        const result = yield* command(
          {
            storyId: STORY,
            command: {
              _tag: "widen",
              writeId: "show-everyone-1",
              blockIds: ["s1"],
              ranges: [{ blockId: "b3", anchor: ANCHOR }],
              gate: TEAM,
              confirmed: true,
            },
          },
          Headers.empty,
        );

        expect(result).toEqual({ applied: true });
        expect(recorded.writes).toEqual([
          {
            _tag: "SubmitWrite",
            request: {
              origin: {
                kind: "agent",
                writeId: `${STORY_GATE_WRITE_PREFIX}${MEMBER.id}:show-everyone-1`,
                passGate: null,
                revisionId: null,
                steerId: null,
                requestedByMemberId: MEMBER.id,
              },
              ops: [
                {
                  _tag: "ungateContent",
                  blockIds: ["s1"],
                  ranges: [BUDGET_RANGE],
                  gate: TEAM,
                },
              ],
              durability: "persisted",
            },
          },
        ]);
        expect(recorded.steers).toEqual([
          {
            data: [
              {
                organizationId: MEMBER.organizationId,
                storyId: STORY,
                memberId: MEMBER.id,
                gateKey: TEAM,
                kind: "gateChanged",
                blockId: "s1",
              },
              {
                organizationId: MEMBER.organizationId,
                storyId: STORY,
                memberId: MEMBER.id,
                gateKey: TEAM,
                kind: "gateChanged",
                blockId: "b3",
                anchor: BUDGET_RANGE,
              },
            ],
          },
        ]);
        expect(recorded.captured.map(({ event }) => event)).toEqual(["story_content_widened"]);
      }).pipe(Effect.provide(servicesLayer({}, recorded)));
    },
  );

  it.scoped("refuses a gate the member doesn't pass and widening without the confirm flag", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");

      const target = { writeId: "w2", blockIds: ["b1"], ranges: [] };
      const foreignNarrow = yield* Effect.exit(
        command(
          { storyId: STORY, command: { _tag: "narrow", ...target, gate: OTHER_TEAM } },
          Headers.empty,
        ),
      );
      const foreignWiden = yield* Effect.exit(
        command(
          {
            storyId: STORY,
            command: { _tag: "widen", ...target, gate: OTHER_TEAM, confirmed: true },
          },
          Headers.empty,
        ),
      );
      const unconfirmed = yield* Effect.exit(
        command(
          {
            storyId: STORY,
            command: { _tag: "widen", ...target, gate: TEAM, confirmed: false },
          },
          Headers.empty,
        ),
      );

      expect([foreignNarrow, foreignWiden, unconfirmed]).toEqual([
        refused("gateNotPassed"),
        refused("gateNotPassed"),
        refused("unconfirmed"),
      ]);
      expect(recorded.writes).toEqual([]);
      expect(recorded.steers).toEqual([]);
    }).pipe(Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("queues narrowing of copies after an applied narrow, never a widen", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");
      const jobs = yield* BackgroundJobsTest;

      yield* command(
        narrow({ blockIds: ["b1"], ranges: [{ blockId: "b3", anchor: ANCHOR }] }),
        Headers.empty,
      );
      yield* command(
        {
          storyId: STORY,
          command: {
            _tag: "widen",
            writeId: "w-widen-copies",
            blockIds: ["b1"],
            ranges: [],
            gate: TEAM,
            confirmed: true,
          },
        },
        Headers.empty,
      );

      const scheduled = yield* jobs.getScheduledJobs;

      expect(scheduled.filter(({ jobId }) => jobId === "narrow-story-blocks")).toMatchObject([
        {
          payload: {
            organizationId: MEMBER.organizationId,
            storyId: STORY,
            blockIds: ["b1", "b3"],
            gate: TEAM,
          },
          idempotencyKey: `${STORY_GATE_WRITE_PREFIX}${MEMBER.id}:w-narrow`,
        },
      ]);
    }).pipe(Effect.provide(servicesLayer({}, recorded)));
  });

  it.scoped("queues no narrowing when the narrow write didn't apply", () => {
    const recorded = recording();

    return Effect.gen(function* () {
      const command = yield* handler("StoryGateCommand");
      const jobs = yield* BackgroundJobsTest;

      const result = yield* command(narrow({ blockIds: ["b1"] }), Headers.empty);
      const scheduled = yield* jobs.getScheduledJobs;

      expect(result).toEqual({ applied: false });
      expect(scheduled.filter(({ jobId }) => jobId === "narrow-story-blocks")).toEqual([]);
    }).pipe(Effect.provide(servicesLayer({ writeOutcome: "blockChanged" }, recorded)));
  });
});
