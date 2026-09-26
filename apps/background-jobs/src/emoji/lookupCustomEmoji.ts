import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_NAME_PATTERN, CUSTOM_REACTION_KEY_PREFIX } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import {
  CUSTOM_EMOJI_LEGEND_SELECT,
  customEmojiModelMeaning,
  liveRowAliased,
  newestRemovedNamed,
} from "#emoji/customEmojiLegend";
import { activeCircleWhere } from "#services/reintersectSearch/access";

export class CustomEmojiNotFoundError extends Schema.TaggedError<CustomEmojiNotFoundError>()(
  "CustomEmojiNotFoundError",
  { reference: Schema.String },
) {
  get message() {
    return `No custom emoji matches :${this.reference}:`;
  }
}

export type CustomEmojiDescribedBy = "team" | "generated" | "none";

export type CustomEmojiSource =
  | { readonly kind: "workspace" }
  | { readonly kind: "circle"; readonly id: string; readonly name: string | null };

export interface ResolvedCustomEmoji {
  readonly id: string;
  readonly name: string;
  readonly aliases: ReadonlyArray<string>;
  readonly meaning: string | null;
  readonly describedBy: CustomEmojiDescribedBy;
  readonly animated: boolean;
  readonly image: string;
  readonly imageTransformedAt: Date | null;
  readonly removed: boolean;
  readonly source: CustomEmojiSource;
}

export interface NormalisedCustomEmojiReference {
  readonly value: string;
  readonly name: Option.Option<string>;
}

export const normaliseCustomEmojiReference = (reference: string) => {
  const bare = reference.trim().replace(/^:+|:+$/g, "");
  const isId = bare.startsWith(CUSTOM_REACTION_KEY_PREFIX);
  const value = isId ? bare.slice(CUSTOM_REACTION_KEY_PREFIX.length) : bare;
  const lowered = value.toLowerCase();

  return {
    value,
    name: Option.liftPredicate(lowered, () => !isId && CUSTOM_EMOJI_NAME_PATTERN.test(lowered)),
  } satisfies NormalisedCustomEmojiReference;
};

const describedBy = (row: { readonly meaning: string | null; readonly caption: string | null }) =>
  Match.value(row).pipe(
    Match.when({ meaning: Match.string }, (): CustomEmojiDescribedBy => "team"),
    Match.when({ caption: Match.string }, (): CustomEmojiDescribedBy => "generated"),
    Match.orElse((): CustomEmojiDescribedBy => "none"),
  );

interface ResolveCustomEmojiReferenceOptions {
  readonly orgId: string;
  readonly reference: string;
  readonly subject: ReintersectSearchSubject;
}

export const resolveCustomEmojiReference = Effect.fn("customEmoji.resolveReference")(function* ({
  orgId,
  reference,
  subject,
}: ResolveCustomEmojiReferenceOptions) {
  const db = yield* PrismaService;

  const { value, name } = normaliseCustomEmojiReference(reference);
  const nameConditions = Option.match(name, {
    onNone: () => [],
    onSome: (candidate): ReadonlyArray<Prisma.CustomEmojiWhereInput> => [
      { activeName: candidate },
      { aliases: { some: { name: candidate } }, deletedAt: null },
      { name: candidate, deletedAt: { not: null } },
    ],
  });
  const rows = yield* db.customEmoji.findMany({
    where: { organizationId: orgId, OR: [{ id: value }, ...nameConditions] },
    select: {
      ...CUSTOM_EMOJI_LEGEND_SELECT,
      image: true,
      imageAnimated: true,
      imageTransformedAt: true,
      teamId: true,
    },
    orderBy: { deletedAt: "desc" },
  });
  const row = yield* pipe(
    Option.flatMap(name, (candidate) => Array.findFirst(rows, (it) => it.activeName === candidate)),
    Option.orElse(() => Option.flatMap(name, (candidate) => liveRowAliased(rows, candidate))),
    Option.orElse(() => Array.findFirst(rows, (it) => it.id === value)),
    Option.orElse(() => Option.flatMap(name, (candidate) => newestRemovedNamed(rows, candidate))),
    Option.match({
      onNone: () => Effect.fail(new CustomEmojiNotFoundError({ reference: value })),
      onSome: Effect.succeed,
    }),
  );
  const source = yield* Option.match(Option.fromNullable(row.teamId), {
    onNone: () => Effect.succeed<CustomEmojiSource>({ kind: "workspace" }),
    onSome: (teamId) =>
      Effect.map(
        db.team.findFirst({
          where: { ...activeCircleWhere(subject), id: teamId },
          select: { name: true },
        }),
        (team): CustomEmojiSource => ({ kind: "circle", id: teamId, name: team?.name ?? null }),
      ),
  });

  return {
    id: row.id,
    name: row.name,
    aliases: Array.map(row.aliases, (alias) => alias.name),
    meaning: customEmojiModelMeaning(row),
    describedBy: describedBy(row),
    animated: row.imageAnimated ?? false,
    image: row.image,
    imageTransformedAt: row.imageTransformedAt,
    removed: row.deletedAt !== null,
    source,
  } satisfies ResolvedCustomEmoji;
});
