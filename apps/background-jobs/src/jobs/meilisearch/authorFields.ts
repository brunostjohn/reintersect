import type { ActorIdentityRow } from "@reintersect/database";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

interface SearchAuthorFieldsOptions {
  readonly author: ActorIdentityRow;
  readonly appStream: { readonly id: string; readonly name: string } | null;
}

export const searchAuthorFields = Effect.fn("meilisearch.searchAuthorFields")(function* ({
  author,
  appStream,
}: SearchAuthorFieldsOptions) {
  const identity = actorIdentity(author);
  const streamFields = Option.match(Option.fromNullable(appStream), {
    onNone: () => ({}),
    onSome: ({ id, name }) => ({ appStreamId: id, appStreamName: name }),
  });

  if (identity.kind === "member") {
    return {
      ...streamFields,
      author: identity.id,
      authorName: identity.name,
      authorKind: "member" as const,
    };
  }

  if (identity.kind === "agent") {
    return { ...streamFields, authorName: identity.name, authorKind: "agent" as const };
  }

  const avatarUrl = yield* resolveActorAvatarUrl({ avatar: identity.avatar, cdn: "apollo" });

  return {
    ...streamFields,
    ...Option.match(avatarUrl, {
      onNone: () => ({}),
      onSome: (url) => ({ authorAvatarUrl: url }),
    }),
    ...Option.match(identity.external, {
      onNone: () => ({}),
      onSome: ({ workspaceName }) => ({ authorWorkspaceName: workspaceName }),
    }),
    authorName: identity.name,
    authorKind: identity.kind,
  };
});
