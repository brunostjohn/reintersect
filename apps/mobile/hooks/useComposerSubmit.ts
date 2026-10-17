import type { JSONContent } from "@tiptap/core";
import type { SelectableCircle } from "@/hooks/useCircleSelection";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import {
  buildDocFromText,
  getContentStatus,
  trimJsonContent,
} from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import * as Sentry from "@sentry/react-native";
import { identity, Option, Schema } from "effect";
import { useNavigationContainerRef, useRouter } from "expo-router";
import { useRef, useState } from "react";
import slugify from "slugify";
import { appendAttachments } from "@/hooks/editor/appendAttachments";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export interface UseComposerSubmitOptions {
  title: string;
  getBodyDoc: () => Promise<JSONContent | null>;
  resolveContent?: (content: JSONContent) => JSONContent;
  bodyIsEmpty: boolean;
  circle: SelectableCircle | null;
  attachmentsReady: boolean;
  attachmentCount: number;
  buildAttachmentNodes: () => JSONContent[];
  draftId?: string;
  isCurrentOwner: () => boolean;
  getDraftRevision: () => number;
  onSubmitted: (revision: number) => void;
}

interface RecoveryDraft {
  readonly id: string;
  readonly title: JSONContent;
  readonly content: JSONContent;
  readonly teamId: string;
}

const CONVERSATION_ROUTE = "conversation/[id]";

const decodeRouteParams = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

const showPublishFailed = (detail: string) =>
  showToast({ detail, kind: "error", title: m.composer_publish_failed() });

interface CurrentRoute {
  name: string;
  params?: object;
}

export const useComposerSubmit = ({
  title,
  getBodyDoc,
  resolveContent = identity,
  bodyIsEmpty,
  circle,
  attachmentsReady,
  attachmentCount,
  buildAttachmentNodes,
  draftId,
  isCurrentOwner,
  getDraftRevision,
  onSubmitted,
}: UseComposerSubmitOptions) => {
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const z = useZero();
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);

  const submittable =
    title.trim().length > 0 &&
    circle !== null &&
    attachmentsReady &&
    (!bodyIsEmpty || attachmentCount > 0) &&
    !pending;

  const failPublish = () => {
    showPublishFailed(m.common_feedback_please_try_again());
    pendingRef.current = false;
    setPending(false);
  };

  const promoteDraft = (draft: RecoveryDraft, teamId: string | null) =>
    observeMutation(() =>
      z.mutate(mutators.postDraft.promote({ ...draft, teamId, updatedAt: Date.now() })),
    ).confirmed;

  const recoverDraft = async (draft: RecoveryDraft) => {
    const saved = (await promoteDraft(draft, draft.teamId)) || (await promoteDraft(draft, null));
    showPublishFailed(
      saved ? m.mobile_composer_publish_failed_saved() : m.common_feedback_please_try_again(),
    );
  };

  const currentRoute = (): CurrentRoute | undefined => navigation.getCurrentRoute();

  const leaveRejectedConversation = (postId: string, circleSlug: string) => {
    const route = currentRoute();
    const onConversation =
      route?.name === CONVERSATION_ROUTE &&
      Option.exists(decodeRouteParams(route.params), (params) => params.id === postId);
    if (!onConversation) return;
    if (router.canGoBack()) router.back();
    else router.replace(`/circle/${circleSlug}`);
  };

  const readContent = async () => {
    const bodyDoc = await getBodyDoc().catch((error: unknown) => {
      Sentry.captureException(error);
      return null;
    });
    const content = bodyDoc && appendAttachments(bodyDoc, buildAttachmentNodes());
    return content && getContentStatus(content).ready ? content : null;
  };

  const createPost = (content: JSONContent, target: SelectableCircle) => {
    const titleDoc = trimJsonContent(buildDocFromText(title.trim()));
    const postSlug = slugify(title.trim(), { lower: true, strict: true, trim: true });
    const id = `${postSlug}-${createId().slice(0, 8)}`;
    const createdAt = Date.now();
    const outcome = observeMutation(() =>
      z.mutate(
        mutators.post.create({
          content: resolveContent(content),
          id,
          teamSlug: target.slug,
          title: titleDoc,
          createdAt,
          eventId: createUlid(createdAt),
          ...(draftId ? { draftId } : {}),
        }),
      ),
    );
    const recovery = { content, id: draftId ?? createId(), teamId: target.teamId, title: titleDoc };

    void outcome.confirmed.then(async (published) => {
      if (published) return;
      captureMobileEvent("post_create_failed", { target_circle_id: target.teamId });
      if (!(await outcome.applied)) return;
      leaveRejectedConversation(id, target.slug);
      await recoverDraft(recovery);
    });

    return { applied: outcome.applied, id };
  };

  const submit = async () => {
    if (!(submittable && circle) || pendingRef.current || !isCurrentOwner()) return;
    pendingRef.current = true;
    setPending(true);
    const revision = getDraftRevision();

    const content = await readContent();
    if (!isCurrentOwner()) return;
    if (!content) {
      failPublish();
      return;
    }

    const post = createPost(content, circle);
    const applied = await post.applied;
    if (!isCurrentOwner()) return;
    if (!applied) {
      failPublish();
      return;
    }

    haptics.success();
    if (getDraftRevision() === revision) onSubmitted(revision);
    router.replace(`/conversation/${post.id}`);
  };

  return { pending, submit, submittable };
};
