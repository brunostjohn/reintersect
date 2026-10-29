import type { QueryResultType } from "@reintersect/database/zero";
import type { ProvenanceMessageSource } from "@reintersect/tiptap/isomorphic";
import { useQuery } from "@reintersect/database/zero/react";
import { actorDisplayName, userDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { Match, Option } from "effect";
import { useRouter } from "expo-router";

type CitedSourceInput = Pick<ProvenanceMessageSource, "kind" | "ref">;

type CitedPost = NonNullable<QueryResultType<typeof queries.citations.citedSource>>;

type CitedKind = "post" | "reply" | "resolution_note";

const citedKindOf = Match.type<CitedSourceInput["kind"]>().pipe(
  Match.when("post", () => Option.some<CitedKind>("post")),
  Match.whenOr("reply", "chat_message", "dm_message", "agent_message", () =>
    Option.some<CitedKind>("reply"),
  ),
  Match.whenOr("resolution_note", "decision", () => Option.some<CitedKind>("resolution_note")),
  Match.when("coding_session", () => Option.none<CitedKind>()),
  Match.exhaustive,
);

const authorNameOf = (kind: CitedKind, post: CitedPost) => {
  if (kind === "post") return actorDisplayName(post.author, "");
  if (kind === "reply") return actorDisplayName(post.comments?.author, "");
  return userDisplayName(post.decisions?.sourceRun?.requestedByMember?.user, "");
};

export const useCitedSource = (source: CitedSourceInput) => {
  const { ref } = source;
  const kind = citedKindOf(source.kind);
  const router = useRouter();
  const [post] = useQuery(
    Option.getOrUndefined(
      Option.map(kind, (cited) => queries.citations.citedSource({ kind: cited, ref })),
    ),
  );

  const navigate = () => {
    if (!post || Option.isNone(kind)) return;
    router.push({
      pathname: "/conversation/[id]",
      params: {
        id: post.id,
        ...(kind.value === "reply" && { replyId: ref }),
        ...(kind.value === "reply" &&
          post.comments?.repliesToId && { parentReplyId: post.comments.repliesToId }),
        ...(kind.value === "resolution_note" && { decisionId: ref }),
      },
    });
  };

  return {
    authorName: Option.match(Option.all({ kind, post: Option.fromNullable(post) }), {
      onNone: () => "",
      onSome: (cited) => authorNameOf(cited.kind, cited.post),
    }),
    navigate,
    post,
  };
};
