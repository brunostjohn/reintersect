import type { Prisma } from "@reintersect/database";
import type { ActorKind } from "@reintersect/database/generatedClient";
import { HashSet, Option, pipe, String } from "effect";

export const PERSON_ACTOR_KINDS = [
  "member",
  "imported",
  "external",
] as const satisfies ReadonlyArray<ActorKind>;

const PERSON_KINDS = HashSet.fromIterable<ActorKind>(PERSON_ACTOR_KINDS);

export const STORY_PERSON_AUTHOR = {
  kind: { in: [...PERSON_ACTOR_KINDS] },
  NOT: { chatImportPerson: { isBot: true } },
} satisfies Prisma.ActorWhereInput;

export const STORY_AUTHOR_SELECT = {
  kind: true,
  memberId: true,
  displayName: true,
  chatImportPerson: { select: { isBot: true } },
} satisfies Prisma.ActorSelect;

export interface StoryAuthorRow {
  readonly kind: ActorKind;
  readonly memberId: string | null;
  readonly displayName: string | null;
  readonly chatImportPerson: { readonly isBot: boolean } | null;
}

export const isStoryPersonAuthor = ({ kind, chatImportPerson }: StoryAuthorRow) =>
  HashSet.has(PERSON_KINDS, kind) && chatImportPerson?.isBot !== true;

export const authorNameOf = ({ memberId, displayName }: StoryAuthorRow) =>
  pipe(
    Option.fromNullable(displayName),
    Option.filter(() => memberId === null),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.match({ onNone: () => ({}), onSome: (authorName) => ({ authorName }) }),
  );
