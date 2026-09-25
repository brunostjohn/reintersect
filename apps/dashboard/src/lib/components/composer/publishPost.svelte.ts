import type { TiptapController } from "@reintersect/tiptap-svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { contentToPlainText, getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
import { mutators } from "@reintersect/zero";
import removeMarkdown from "remove-markdown";
import slugify from "slugify";
import { toast } from "svelte-sonner";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { useZero } from "$lib/components/zero";
import { dev } from "$lib/utils";

interface PostPublisherOptions {
  title: TiptapController;
  content: TiptapController;
}

interface PublishOptions {
  circle: { id: string; slug: string } | undefined;
  draftId?: string;
}

export interface PostPublication {
  postId: string;
  path: string;
  client: Promise<boolean>;
  server: Promise<boolean>;
}

class PostPublisher {
  #options: PostPublisherOptions;
  #zero: ReturnType<typeof useZero>;
  #isPending = $state(false);

  constructor(options: PostPublisherOptions) {
    this.#options = options;
    this.#zero = useZero();
  }

  get isPending(): boolean {
    return this.#isPending;
  }

  publish({ circle, draftId }: PublishOptions): PostPublication | undefined {
    if (this.#isPending || !circle) return;

    const { title, content } = this.#options;
    const titleReady = !getDocStatus(title.editor.state.doc).isEmpty;
    const contentReady = getDocStatus(content.editor.state.doc).ready;
    if (!(titleReady && contentReady)) return;

    const trimmedTitle = trimJsonContent(title.getJSON());
    const trimmedContent = trimJsonContent(content.getJSON());
    if (!(trimmedTitle.content?.length && trimmedContent.content?.length)) return;

    this.#isPending = true;

    let hasReportedFailure = false;
    const reportOnce = (error: unknown) => {
      if (hasReportedFailure) return;

      hasReportedFailure = true;
      analytics.capture("post_create_failed", { target_circle_id: circle.id });
      // biome-ignore lint/suspicious/noConsole: publish failures need to be visible in development
      if (dev) console.error(error);
      toast.error(m.composer_publish_failed(), {
        description: m.common_feedback_please_try_again(),
      });
    };

    const postTitle = slugify(removeMarkdown(contentToPlainText(trimmedTitle, "title")), {
      lower: true,
      strict: true,
      trim: true,
    });
    const id = `${postTitle}-${createId().slice(0, 8)}`;
    const createdAt = Date.now();

    const { client, server } = this.#zero.mutate(
      mutators.post.create({
        title: trimmedTitle,
        content: trimmedContent,
        teamSlug: circle.slug,
        id,
        createdAt,
        eventId: createUlid(createdAt),
        ...(draftId === undefined ? {} : { draftId }),
      }),
    );

    const clientAcceptance = client
      .catch((error) => ({ type: "error" as const, error }))
      .then((outcome) => {
        if (outcome.type !== "error") return true;

        this.#isPending = false;
        reportOnce(outcome.error);
        return false;
      });
    const serverSettlement = server
      .catch((error) => ({ type: "error" as const, error }))
      .then((outcome) => {
        this.#isPending = false;
        if (outcome.type !== "error") return true;

        reportOnce(outcome.error);
        return false;
      });

    return {
      postId: id,
      path: resolve(`/circles/${circle.slug}/conversation/${id}`),
      client: clientAcceptance,
      server: serverSettlement,
    };
  }
}

export const createPostPublisher = (options: PostPublisherOptions): PostPublisher =>
  new PostPublisher(options);
