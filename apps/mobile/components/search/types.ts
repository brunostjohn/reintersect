import type { ChatArchiveHrefOptions } from "@/components/chatArchive/archiveProvider";
import type { SearchSections } from "@/lib/meilisearch/types";

export interface RecordSearchSelection {
  type: "circle" | "member" | "post" | "decision" | "file" | "agent_conversation" | "link";
  circleId?: string;
  memberId?: string;
  postId?: string;
  decisionId?: string;
  fileUploadId?: string;
  agentConversationId?: string;
}

export interface OpenHandlers {
  openCircle: (slug: string) => void;
  openPerson: (memberId: string) => void;
  openPost: (postId: string) => void;
  openReply: (postId: string, replyId: string, parentReplyId?: string) => void;
  openDecision: (postId: string, decisionId: string) => void;
  openFile: (fileUploadId: string, page?: number) => void;
  openVideo: (fileUploadId: string, timeMs?: number) => void;
  openAgent: (id: string) => void;
  openLink: (url: string) => void;
  openChatArchive: (target: ChatArchiveHrefOptions) => void;
}

export interface SearchResultsProps {
  sections: SearchSections;
  open: OpenHandlers;
  recordSearch: (selection: RecordSearchSelection) => void;
}
