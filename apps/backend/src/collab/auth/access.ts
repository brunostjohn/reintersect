import type {
  ActivitySession,
  Prisma,
  StoryAudienceRow,
  StoryReaderFacts,
} from "@reintersect/database";
import {
  loadStoryReaderFacts,
  PrismaService,
  readerPassesStoryGate,
  storyAudienceAllows,
  storyAudienceGate,
  storyComposeAllows,
} from "@reintersect/database";
import { parseStoryGate, type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import {
  Array,
  Clock,
  Data,
  Duration,
  Effect,
  HashMap,
  Option,
  Order,
  type Predicate,
  pipe,
  Ref,
  Schema,
} from "effect";
import { signatureHash } from "#collab/room";
import { StoryNotFoundError } from "#collab/types";
import { DbError } from "#errors/index";

const STORY_ACCESS_CACHE_TTL = Duration.seconds(30);

export interface StoryReaderSignature {
  readonly gates: ReadonlyArray<StoryGate>;
  readonly sigHash: string;
}

export interface StoryAccessOptions {
  readonly session: ActivitySession;
  readonly storyId: string;
}

export interface StoryGatePassOptions {
  readonly session: ActivitySession;
  readonly gate: StoryGate;
}

interface StoryReaderAccess {
  readonly story: StoryAudienceRow;
  readonly signature: Option.Option<StoryReaderSignature>;
}

export interface ReaderSignatureOptions {
  readonly salt: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly facts: StoryReaderFacts;
}

export const readerSignature = ({ salt, gates, facts }: ReaderSignatureOptions) => {
  const passing = pipe(
    gates,
    Array.filter((gate) => readerPassesStoryGate(parseStoryGate(gate), facts)),
    Array.dedupe,
    Array.sort(Order.string),
  );

  return { gates: passing, sigHash: signatureHash({ salt, gates: passing }) };
};

const STORY_ACCESS_SELECT = {
  id: true,
  organizationId: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  composeState: true,
  composeRequestedByMemberId: true,
  doc: {
    select: { secretSalt: true, absorbedIntoStoryId: true, gates: { select: { gate: true } } },
  },
} satisfies Prisma.StorySelect;

const accessKey = ({ session, storyId }: StoryAccessOptions) =>
  Data.struct({
    memberId: session.memberId,
    orgId: session.orgId,
    userId: session.userId,
    storyId,
  });

type StoryAccessKey = ReturnType<typeof accessKey>;

interface StoryAccessCacheEntry {
  readonly access: StoryReaderAccess;
  readonly expiresAt: number;
}

interface StoryAccessCacheState {
  readonly generation: number;
  readonly entries: HashMap.HashMap<StoryAccessKey, StoryAccessCacheEntry>;
}

export class StoryAccess extends Effect.Service<StoryAccess>()(
  "@reintersect/backend/collab/StoryAccess",
  {
    dependencies: [PrismaService.Default],

    effect: Effect.gen(function* () {
      const db = yield* PrismaService;

      const state = yield* Ref.make<StoryAccessCacheState>({
        generation: 0,
        entries: HashMap.empty(),
      });

      const resolveAccess = Effect.fn("storyAccess.resolve")(
        function* (key: StoryAccessKey) {
          const session = { memberId: key.memberId, orgId: key.orgId, userId: key.userId };

          yield* Effect.annotateCurrentSpan({ storyId: key.storyId, memberId: key.memberId });

          const { doc, ...story } = yield* db.story
            .findFirst({
              where: { id: key.storyId, organizationId: key.orgId },
              select: STORY_ACCESS_SELECT,
            })
            .pipe(Effect.flatMap(Option.fromNullable));
          const storedDoc = Option.fromNullable(doc);

          if (Option.exists(storedDoc, ({ absorbedIntoStoryId }) => absorbedIntoStoryId !== null)) {
            return yield* new StoryNotFoundError({ storyId: key.storyId });
          }

          const storedGates = Option.match(storedDoc, {
            onNone: () => Array.empty<StoryGate>(),
            onSome: ({ gates }) =>
              pipe(
                gates,
                Array.filterMap(({ gate }) => Schema.decodeUnknownOption(StoryGateSchema)(gate)),
              ),
          });

          const facts = yield* loadStoryReaderFacts({
            session,
            gates: Array.appendAll(
              Array.map(storedGates, parseStoryGate),
              Option.toArray(storyAudienceGate(story)),
            ),
          }).pipe(Effect.provideService(PrismaService, db));

          if (!(storyAudienceAllows(story, facts) && storyComposeAllows(story, key.memberId))) {
            return yield* new StoryNotFoundError({ storyId: key.storyId });
          }

          return {
            story,
            signature: Option.map(storedDoc, ({ secretSalt }) =>
              readerSignature({ salt: secretSalt, gates: storedGates, facts }),
            ),
          } satisfies StoryReaderAccess;
        },
        (effect, key) =>
          effect.pipe(
            Effect.catchTags({
              NoSuchElementException: () =>
                Effect.fail(new StoryNotFoundError({ storyId: key.storyId })),
              PrismaConnectionError: () =>
                Effect.fail(new DbError({ message: "Failed to load story access" })),
            }),
          ),
      );

      const readerAccess = Effect.fn("storyAccess.readerAccess")(function* (
        options: StoryAccessOptions,
      ) {
        const key = accessKey(options);
        const now = yield* Clock.currentTimeMillis;
        const { generation, entries } = yield* Ref.get(state);

        const cached = pipe(
          HashMap.get(entries, key),
          Option.filter(({ expiresAt }) => expiresAt > now),
        );
        if (Option.isSome(cached)) return cached.value.access;

        const access = yield* resolveAccess(key);
        const entry: StoryAccessCacheEntry = {
          access,
          expiresAt: now + Duration.toMillis(STORY_ACCESS_CACHE_TTL),
        };

        yield* Ref.update(state, (current) =>
          current.generation === generation
            ? {
                generation,
                entries: pipe(
                  current.entries,
                  HashMap.filter(({ expiresAt }) => expiresAt > now),
                  HashMap.set(key, entry),
                ),
              }
            : current,
        );

        return access;
      });

      const invalidateMatching = (matches: Predicate.Predicate<StoryAccessKey>) =>
        Ref.update(state, ({ generation, entries }) => ({
          generation: generation + 1,
          entries: HashMap.filter(entries, (_, key) => !matches(key)),
        }));

      return {
        canOpen: Effect.fn("storyAccess.canOpen")(function* (options: StoryAccessOptions) {
          const { story } = yield* readerAccess(options);

          return { story };
        }),
        signature: Effect.fn("storyAccess.signature")(function* (options: StoryAccessOptions) {
          const { signature } = yield* readerAccess(options);

          return yield* Option.match(signature, {
            onNone: () => Effect.fail(new StoryNotFoundError({ storyId: options.storyId })),
            onSome: Effect.succeed,
          });
        }),
        passesGate: Effect.fn("storyAccess.passesGate")(function* ({
          session,
          gate,
        }: StoryGatePassOptions) {
          const parsed = parseStoryGate(gate);
          const facts = yield* loadStoryReaderFacts({ session, gates: [parsed] }).pipe(
            Effect.provideService(PrismaService, db),
            Effect.catchTag("PrismaConnectionError", () =>
              Effect.fail(new DbError({ message: "Failed to load story access" })),
            ),
          );

          return readerPassesStoryGate(parsed, facts);
        }),
        invalidateMember: Effect.fn("storyAccess.invalidateMember")((memberId: string) =>
          invalidateMatching((key) => key.memberId === memberId),
        ),
        invalidateStory: Effect.fn("storyAccess.invalidateStory")((storyId: string) =>
          invalidateMatching((key) => key.storyId === storyId),
        ),
        invalidateAll: invalidateMatching(() => true),
      };
    }),
  },
) {}
