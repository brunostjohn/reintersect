import type { CurrentSelectionAnchor } from "./selectionAnchor.svelte.ts";
import type {
  AnchorSurfaceActions,
  ConversationAnchorTarget,
  TextReactionAnchorsInput,
} from "./types.ts";
import { type TextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { teamReactionActor } from "$lib/components/reactions/reactionActors";
import { useQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
import { useAnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
import { buildQuoteFromSelection, quoteComposerTarget } from "./quoteFromSelection.ts";
import { groupTextReactions } from "./textReactionGroups.ts";
import { useTextReactionMutations } from "./textReactionMutations.svelte.ts";

export const useTextReactionAnchors = (get: () => TextReactionAnchorsInput) => {
  const auth = useAuthContext();
  const quoteComposer = useQuoteComposer();
  const mutations = useTextReactionMutations(() => get().target);

  const groups = $derived(
    groupTextReactions({
      reactions: get().reactions,
      actorOf: teamReactionActor,
      viewerKey: auth.userId,
    }),
  );

  const ownReactionId = (emoji: string, anchor: TextAnchor) =>
    pipe(
      Array.findFirst(groups, ({ key }) => key === textAnchorKey(anchor)),
      Option.flatMap(({ rows }) => Array.findFirst(rows, (row) => row.emoji === emoji)),
      Option.flatMapNullable(({ myReactionId }) => myReactionId),
    );

  const actions: AnchorSurfaceActions = {
    get teamId() {
      return get().target.teamId;
    },
    canReact: () => true,
    react: mutations.reactFromSelection,
    quote:
      quoteComposer &&
      ((current: CurrentSelectionAnchor) => {
        const { target } = get();

        quoteComposer.insertQuote(
          quoteComposerTarget(target),
          buildQuoteFromSelection({
            current,
            type: "comments",
            source: { kind: target.kind, id: target.id },
          }),
        );
      }),
  };

  const selectionTarget = $derived<ConversationAnchorTarget>({ ...get().target, actions });

  return useAnchoredReactionSurface(() => ({
    id: get().target.id,
    groups,
    viewerKey: auth.userId,
    target: selectionTarget,
    react: mutations.react,
    unreact: (emoji, anchor) =>
      Option.match(ownReactionId(emoji, anchor), {
        onNone: () => undefined,
        onSome: (reactionId) => mutations.unreact(emoji, reactionId),
      }),
  }));
};
