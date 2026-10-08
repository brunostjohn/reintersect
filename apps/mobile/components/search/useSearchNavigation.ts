import type { OpenHandlers, RecordSearchSelection } from "@/components/search/types";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useOpenAgentLink } from "@/components/agents/AgentLink";
import { useOpenChatArchive } from "@/components/chatArchive/useOpenChatArchive";
import { runMutation } from "@/lib/runMutation";

export const useSearchNavigation = (query: string) => {
  const router = useRouter();
  const zero = useZero();
  const openLink = useOpenAgentLink();
  const openArchive = useOpenChatArchive();

  const recordSearch = (selection: RecordSearchSelection) => {
    runMutation(
      zero.mutate(
        mutators.searches.create({
          id: createId(),
          query,
          createdAt: Date.now(),
          surface: "palette",
          ...selection,
        }),
      ),
      { silent: true },
    );
  };

  const open: OpenHandlers = {
    openCircle: (slug) => router.push(`/circle/${slug}`),
    openPerson: (memberId) => router.push(`/person/${memberId}`),
    openPost: (postId) => router.push(`/conversation/${postId}`),
    openReply: (postId, replyId, parentReplyId) =>
      router.push({
        pathname: "/conversation/[id]",
        params: { id: postId, replyId, ...(parentReplyId && { parentReplyId }) },
      }),
    openDecision: (postId, decisionId) =>
      router.push({ pathname: "/conversation/[id]", params: { id: postId, decisionId } }),
    openFile: (fileUploadId, page) =>
      router.push({
        pathname: "/file/[id]",
        params: { id: fileUploadId, ...(page && { page: String(page) }) },
      }),
    openVideo: (fileUploadId, timeMs) =>
      router.push({
        pathname: "/video/[id]",
        params: { id: fileUploadId, ...(timeMs !== undefined && { timeMs: String(timeMs) }) },
      }),
    openAgent: (id) => router.push({ pathname: "/agent/[id]", params: { id } }),
    openLink,
    openChatArchive: (target) => openArchive({ ...target, source: "search" }),
  };

  return { open, recordSearch };
};
