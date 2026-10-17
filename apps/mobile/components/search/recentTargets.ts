import type { JSONContent } from "@tiptap/core";
import type { OpenHandlers, SearchConversationTarget } from "@/components/search/types";
import type { RecentSearch } from "@/hooks/useRecentSearches";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { circleLabel } from "@/components/search/format";
import { memberDisplayName } from "@/lib/people";

export type RecentVisual =
  | { kind: "emoji"; emoji: string }
  | { kind: "member"; memberId: string }
  | { kind: "conversation" }
  | { kind: "decision" }
  | { kind: "file"; mimeType: string }
  | { kind: "agent"; id: string };

export interface RecentTarget {
  title: string;
  subtitle?: string;
  visual: RecentVisual;
  open: () => void;
  circleId?: string;
  personId?: string;
  conversation?: SearchConversationTarget;
  agentId?: string;
}

export interface RecentTargetOptions {
  search: RecentSearch["search"];
  open: OpenHandlers;
  agentTitle: string;
}

type RecentTargetBuilder = (options: RecentTargetOptions) => RecentTarget | undefined;

const RECENT_TARGETS: Record<string, RecentTargetBuilder> = {
  circle: ({ search: { selectedCircle }, open }) =>
    selectedCircle
      ? {
          title: selectedCircle.name,
          subtitle: selectedCircle.description || m.common_labels_circle(),
          visual: { kind: "emoji", emoji: selectedCircle.emoji ?? "#" },
          open: () => open.openCircle(selectedCircle.slug),
          circleId: selectedCircle.id,
        }
      : undefined,
  member: ({ search: { selectedMember }, open }) =>
    selectedMember
      ? {
          title: memberDisplayName(selectedMember.user),
          subtitle: selectedMember.subtitle || m.palette_row_person_fallback(),
          visual: { kind: "member", memberId: selectedMember.id },
          open: () => open.openPerson(selectedMember.id),
          personId: selectedMember.id,
        }
      : undefined,
  post: ({ search: { selectedPost }, open }) => {
    if (!selectedPost) return undefined;
    const author = selectedPost.author?.member?.user?.firstName;
    const circle = circleLabel(selectedPost.team);
    const authorId = selectedPost.author?.member?.id;
    return {
      title: plainTextFromContent(selectedPost.title as JSONContent),
      subtitle: author && circle ? m.mobile_search_result_context({ author, circle }) : circle,
      visual: authorId ? { kind: "member", memberId: authorId } : { kind: "conversation" },
      open: () => open.openPost(selectedPost.id),
      conversation: { postId: selectedPost.id, teamId: selectedPost.teamId },
    };
  },
  decision: ({ search: { selectedDecision }, open }) => {
    if (!selectedDecision) return undefined;
    const circleName = selectedDecision.post?.team?.name;
    return {
      title: selectedDecision.titleText,
      subtitle: circleName
        ? m.palette_row_decision_in_circle({ circleName })
        : m.common_labels_decision(),
      visual: { kind: "decision" },
      open: () => open.openDecision(selectedDecision.postId, selectedDecision.id),
      conversation: { postId: selectedDecision.postId, teamId: selectedDecision.post?.teamId },
    };
  },
  file: ({ search: { selectedFileUpload, selectedPost }, open }) => {
    if (!selectedFileUpload) return undefined;
    const { id, fileName, mimeType, agentConversationId } = selectedFileUpload;
    return {
      title: fileName,
      subtitle: agentConversationId
        ? m.palette_agent_chat_context()
        : (circleLabel(selectedPost?.team) ?? m.common_labels_file()),
      visual: { kind: "file", mimeType },
      open: () => (mimeType.startsWith("video/") ? open.openVideo(id) : open.openFile(id)),
    };
  },
  agent_conversation: ({ search: { selectedAgentConversation }, open, agentTitle }) =>
    selectedAgentConversation
      ? {
          title: selectedAgentConversation.title || m.palette_untitled_agent_chat(),
          subtitle: m.palette_row_agent_chat_context({ nounTitle: agentTitle }),
          visual: { kind: "agent", id: selectedAgentConversation.id },
          open: () => open.openAgent(selectedAgentConversation.id),
          agentId: selectedAgentConversation.id,
        }
      : undefined,
};

export const recentTargetOf = (options: RecentTargetOptions) =>
  RECENT_TARGETS[options.search.type]?.(options);
