import type { ActorIdentityRow } from "@reintersect/database";
import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { StoryAuthorContext } from "./storyPeople";
import type { StoryQuoteFact } from "./types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, HashMap, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { storyKey } from "./storyKeys";
import { storyAuthor } from "./storyPeople";

const QUOTED_SELECT = {
  id: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  team: { select: { name: true, emoji: true } },
} as const;

interface QuotedRow {
  readonly id: string;
  readonly createdAt: Date;
  readonly author: ActorIdentityRow;
  readonly team: { readonly name: string; readonly emoji: string } | null;
}

interface FactEntriesOptions {
  readonly prefix: "reply" | "post";
  readonly rows: ReadonlyArray<QuotedRow>;
  readonly authors: StoryAuthorContext;
}

const factEntries = ({ prefix, rows, authors }: FactEntriesOptions) =>
  Array.map(rows, ({ id, createdAt, author, team }) => {
    const { name, avatarUrl } = storyAuthor(author, authors);

    return [
      `${prefix}:${id}`,
      {
        author: { name, avatarUrl },
        place: team,
        at: DateTime.formatIso(DateTime.unsafeMake(createdAt)),
      } satisfies StoryQuoteFact,
    ] as const;
  });

const VIDEO_OWNER_SELECT = {
  id: true,
  commentId: true,
  uploadLocation: true,
  locationId: true,
  agentConversationId: true,
} as const;

interface VideoOwnerRow {
  readonly commentId: string | null;
  readonly uploadLocation: string | null;
  readonly locationId: string | null;
  readonly agentConversationId: string | null;
}

const coverableOwnerOf = ({
  commentId,
  uploadLocation,
  locationId,
  agentConversationId,
}: VideoOwnerRow) =>
  pipe(
    Option.map(Option.fromNullable(commentId), (id) => storyKey({ kind: "chatMessage", id })),
    Option.orElse(() =>
      Option.map(
        Option.filter(Option.fromNullable(locationId), () => uploadLocation === "Post"),
        (id) => storyKey({ kind: "conversation", id }),
      ),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(agentConversationId), (id) =>
        storyKey({ kind: "agentChat", id }),
      ),
    ),
  );

const idsOfKind = (sources: ReadonlyArray<QuoteSource>, kind: QuoteSource["kind"]) =>
  Array.dedupe(
    Array.filterMap(sources, (source) =>
      source.kind === kind ? Option.some(source.id) : Option.none(),
    ),
  );

export interface LoadStoryQuoteFactsOptions {
  readonly organizationId: string;
  readonly sources: ReadonlyArray<QuoteSource>;
  readonly authors: StoryAuthorContext;
}

export const loadStoryQuoteFacts = Effect.fn("publicLinks.snapshot.storyQuoteFacts")(
  function* ({ organizationId, sources, authors }: LoadStoryQuoteFactsOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(sources)) {
      return {
        quotes: HashMap.empty<string, StoryQuoteFact>(),
        videoOwners: HashMap.empty<string, string>(),
      };
    }

    const [replies, posts, videos] = yield* Effect.all(
      [
        db.teamMessageBoardPostComment.findMany({
          where: { id: { in: idsOfKind(sources, "reply") }, team: { orgId: organizationId } },
          select: QUOTED_SELECT,
        }),
        db.teamMessageBoardPost.findMany({
          where: { id: { in: idsOfKind(sources, "post") }, team: { orgId: organizationId } },
          select: QUOTED_SELECT,
        }),
        db.fileUpload.findMany({
          where: { id: { in: idsOfKind(sources, "video") }, member: { organizationId } },
          select: VIDEO_OWNER_SELECT,
        }),
      ],
      { concurrency: 3 },
    );

    return {
      quotes: HashMap.fromIterable([
        ...factEntries({ prefix: "reply", rows: replies, authors }),
        ...factEntries({ prefix: "post", rows: posts, authors }),
      ]),
      videoOwners: HashMap.fromIterable(
        Array.filterMap(videos, (video) =>
          Option.map(coverableOwnerOf(video), (owner) => [video.id, owner] as const),
        ),
      ),
    };
  },
  Effect.mapError(() => new DbError({ message: "Failed to load who a story quotes" })),
);
