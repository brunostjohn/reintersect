import type { QueryResultDetails } from "@reintersect/database/zero";
import type { MentionNodeAttrs } from "@reintersect/tiptap/isomorphic";
import type { MentionChipStatus } from "@reintersect/tiptap/react-native";
import type { JSONContent } from "@tiptap/core";
import type { MdxAttributes } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { plainTextFromContent, toMentionable } from "@reintersect/tiptap/isomorphic";
import {
  MentionNode,
  mentionFallbackLeading,
  MentionChip as NativeMentionChip,
} from "@reintersect/tiptap/react-native";
import { TextClassContext } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { stringAttr } from "./attrs";

const MentionChip = (attrs: MentionNodeAttrs) => (
  <TextClassContext.Provider value="text-body">
    <MentionNode node={{ type: "mention", attrs: { ...attrs } }} renderElement={() => null} />
  </TextClassContext.Provider>
);

interface ResolvedMentionProps {
  id: string;
  label: string | undefined;
}

const PersonMention = ({ id, label }: ResolvedMentionProps) => {
  const [person] = useQuery(queries.people.person({ memberId: id }));

  return (
    <MentionChip
      id={id}
      itemType="person"
      text={person?.user?.name ?? label ?? m.mentions_type_person()}
    />
  );
};

const missingMentionStatus = (
  postDetails: QueryResultDetails,
  conversationDetails: QueryResultDetails,
): MentionChipStatus => {
  if (postDetails.type === "error" || conversationDetails.type === "error") return "error";
  return "unavailable";
};

const ConversationMention = ({ id, label }: ResolvedMentionProps) => {
  const [post, postDetails] = useQuery(queries.posts.thisPost({ postId: id }));
  const [conversation, conversationDetails] = useQuery(queries.ai.conversation({ id }));
  const title = post?.title ? plainTextFromContent(post.title as JSONContent).trim() : "";

  if (post !== undefined)
    return (
      <MentionChip
        id={id}
        itemType="post"
        text={title || label || m.mentions_type_post()}
        emoji={post.team?.emoji}
      />
    );

  if (conversation !== undefined)
    return (
      <MentionChip
        id={id}
        itemType="agentConversation"
        text={conversation.title || m.mentions_type_agent_conversation()}
      />
    );

  if (postDetails.type === "unknown" || conversationDetails.type === "unknown") return null;

  const attrs = { id, itemType: "post" } as const;

  return (
    <TextClassContext.Provider value="text-body">
      <NativeMentionChip
        attrs={attrs}
        label={m.mentions_type_post()}
        leading={mentionFallbackLeading(attrs)}
        status={missingMentionStatus(postDetails, conversationDetails)}
      />
    </TextClassContext.Provider>
  );
};

interface CircleMentionProps {
  id: string | undefined;
  slug: string | undefined;
  label: string | undefined;
}

const CircleMention = ({ id, slug, label }: CircleMentionProps) => {
  const [byId] = useQuery(id !== undefined && queries.circles.byId({ circleId: id }));
  const [bySlug] = useQuery(
    id === undefined && slug !== undefined && queries.circles.findBySlug({ teamSlug: slug }),
  );
  const circle = byId ?? bySlug;

  return (
    <MentionChip
      id={circle?.id ?? id ?? null}
      itemType="circle"
      text={circle?.name ?? label ?? slug ?? m.common_labels_circle()}
      emoji={circle?.emoji}
    />
  );
};

export const MdxMention = ({ attributes }: { attributes: MdxAttributes }) => {
  const itemType = toMentionable(stringAttr(attributes.type) ?? "");
  const id = stringAttr(attributes.id);
  const slug = stringAttr(attributes.slug);
  const label = stringAttr(attributes.label);

  if (itemType === "circle" && (id !== undefined || slug !== undefined))
    return <CircleMention id={id} slug={slug} label={label} />;
  if (itemType === "person" && id !== undefined) return <PersonMention id={id} label={label} />;
  if (itemType === "post" && id !== undefined) return <ConversationMention id={id} label={label} />;
  return label === undefined ? null : <MentionChip id={null} itemType="person" text={label} />;
};
