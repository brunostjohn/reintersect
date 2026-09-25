import type { ComposerEditors, ComposerPersistence, SimilarSearchOutcome } from "./types";
import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { composerState } from "$lib/components/composer/composerState.svelte";
import { createPostPublisher } from "$lib/components/composer/publishPost.svelte";

interface PostComposerPublicationOptions extends ComposerEditors {
  persistence: ComposerPersistence;
  selectedCircle: () => { id: string; slug: string } | undefined;
  similarSearchOutcome: () => SimilarSearchOutcome;
  onClientAccepted: () => void;
}

export const usePostComposerPublication = (options: PostComposerPublicationOptions) => {
  const publisher = createPostPublisher({ title: options.title, content: options.content });

  const submit = async (): Promise<void> => {
    const circle = options.selectedCircle();
    if (!circle) return;

    const searchOutcome = options.similarSearchOutcome();
    const returnPath = `${page.url.pathname}${page.url.search}${page.url.hash}`;
    const publication = publisher.publish({
      circle,
      draftId: options.persistence.publicationDraftId,
    });
    if (!publication) return;

    const attempt = options.persistence.beginPublish();
    if (!(await publication.client)) {
      attempt.settleClient("rejected");
      return;
    }

    options.onClientAccepted();
    attempt.settleClient("accepted");

    const navigation = goto(publication.path)
      .then(() => true)
      .catch(() => {
        toast.error(m.composer_open_conversation_failed());
        return false;
      });

    void publication.server.then(async (published) => {
      if (published) {
        attempt.settleServer({ outcome: "accepted" });
        analytics.capture("similar_conversations_search_outcome", {
          target_circle_id: circle.id,
          outcome: searchOutcome.outcome,
          post_id: publication.postId,
          query_count: searchOutcome.queryCount,
          result_count: searchOutcome.resultCount,
        });
        return;
      }

      const navigated = await navigation;
      const onOptimisticPath = navigated && page.url.pathname === publication.path;
      const recovery = attempt.settleServer({
        outcome: "rejected",
        composerOpen: composerState.open,
        onOptimisticPath,
      });

      if (onOptimisticPath) await goto(returnPath).catch(() => undefined);
      if (!recovery) return;

      if (recovery.type === "draft") {
        composerState.openSavedDraft(recovery.draftId);
        return;
      }

      composerState.openFrom({ circleId: circle.id, entrypoint: "unknown" });
    });
  };

  return {
    get pending() {
      return publisher.isPending;
    },
    submit,
  };
};
