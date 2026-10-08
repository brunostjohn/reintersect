import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { JSONContent } from "@tiptap/core";
import type { AgentMessageAuthor } from "@/components/agents/AgentUserBubble";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { AgentMessageAttachments } from "@/components/agents/AgentMessageAttachments";
import { AgentUserBubble } from "@/components/agents/AgentUserBubble";

interface AgentAttachment {
  position: number;
  fileUpload?: { id: string; fileName: string; mimeType: string } | null;
}

interface AgentLiveUserMessageProps {
  message: AgentUIMessage;
}

export const AgentLiveUserMessage = ({ message }: AgentLiveUserMessageProps) => {
  const copyText = message.parts
    .flatMap((part) => (part.type === "text" ? [part.text.trim()] : []))
    .filter((text) => text.length > 0)
    .join("\n\n");

  return (
    <AgentUserBubble testID={`agentMessage-${message.id}`} copyText={copyText}>
      {message.parts.map((part, index) => {
        const key = `${message.id}-${index}`;
        if (part.type === "text")
          return <AgentMarkdown key={key} content={part.text} tone="reading" />;
        if (part.type === "data-userContent")
          return (
            <TiptapContent
              key={key}
              content={part.data}
              textClassName="text-[17px] leading-[24px]"
            />
          );
        return null;
      })}
    </AgentUserBubble>
  );
};

interface AgentUserMessageProps {
  id: string;
  content: unknown;
  attachments?: readonly AgentAttachment[];
  author?: AgentMessageAuthor;
  onAddReaction?: () => void;
  onEdit?: () => void;
}

const BLOCK_NODE_TYPES = new Set([
  "blockquote",
  "bulletList",
  "codeBlock",
  "orderedList",
  "table",
  "taskList",
]);

const hasBlockStructure = (content: JSONContent) =>
  content.content?.some((node) => BLOCK_NODE_TYPES.has(node.type ?? "")) ?? false;

export const AgentUserMessage = ({
  id,
  content,
  attachments = [],
  author,
  onAddReaction,
  onEdit,
}: AgentUserMessageProps) => (
  <AgentUserBubble
    testID={`agentMessage-${id}`}
    wide={hasBlockStructure(content as JSONContent)}
    author={author}
    onAddReaction={onAddReaction}
    copyText={plainTextFromContent(content as JSONContent)}
    attachments={<AgentMessageAttachments attachments={attachments} />}
    onEdit={onEdit}
  >
    <TiptapContent content={content as JSONContent} textClassName="text-[17px] leading-[24px]" />
  </AgentUserBubble>
);
