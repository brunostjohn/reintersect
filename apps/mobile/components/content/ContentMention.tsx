import type { MentionNodeAttrs } from "@reintersect/tiptap/isomorphic";
import type { MentionChipStatus } from "@reintersect/tiptap/react-native";
import type { JSONContent } from "@tiptap/core";
import { useQuery } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import {
  ChipEmoji,
  ChipGlyph,
  MentionChip,
  mentionFallbackLabel,
  StaticMention,
} from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Blobatar } from "@/components/Blobatar";
import { AppMark } from "@/components/blocks/core/AppMark";
import { useInstalledApps } from "@/components/blocks/core/useInstalledApps";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { externalAuthor } from "@/components/connect/externalAuthor";
import { ReintersectGlyph } from "@/components/content/ReintersectGlyph";

const AVATAR_SIZE = 14;

interface QueryDetails {
  type: string;
}

const statusOf = (row: unknown, details: QueryDetails): MentionChipStatus => {
  if (row !== undefined && row !== null) return "available";
  return details.type === "complete" ? "unavailable" : "available";
};

interface ResolvedMentionProps {
  attrs: MentionNodeAttrs;
  id: string;
}

const ExternalPersonMention = ({ attrs, id }: ResolvedMentionProps) => {
  const [actor, details] = useQuery(queries.connect.externalPerson({ actorId: id }));
  const external = Option.getOrUndefined(externalAuthor(actor));

  return (
    <MentionChip
      attrs={attrs}
      label={external?.name ?? mentionFallbackLabel(attrs)}
      leading={
        <ExternalPersonAvatar
          id={id}
          name={external?.name ?? mentionFallbackLabel(attrs)}
          imageUrl={external?.avatarUrl}
          size={AVATAR_SIZE}
        />
      }
      status={statusOf(actor, details)}
    />
  );
};

const PersonMention = ({ attrs, id }: ResolvedMentionProps) => {
  const [person, details] = useQuery(queries.people.person({ memberId: id }));

  if (person === undefined && details.type === "complete") {
    return <ExternalPersonMention attrs={attrs} id={id} />;
  }

  return (
    <MentionChip
      attrs={attrs}
      label={person?.user?.name ?? mentionFallbackLabel(attrs)}
      leading={<AvatarWrapper memberId={id} className="size-3.5" />}
      status={statusOf(person, details)}
    />
  );
};

const CircleMention = ({ attrs, id }: ResolvedMentionProps) => {
  const [circle, details] = useQuery(queries.circles.byId({ circleId: id }));

  return (
    <MentionChip
      attrs={attrs}
      label={circle?.name ?? mentionFallbackLabel(attrs)}
      leading={<ChipEmoji emoji={circle?.emoji ?? attrs.emoji ?? "#"} />}
      status={statusOf(circle, details)}
    />
  );
};

const PostMention = ({ attrs, id }: ResolvedMentionProps) => {
  const [post, details] = useQuery(queries.posts.reference({ postId: id }));
  const title = post?.title ? plainTextFromContent(post.title as JSONContent).trim() : "";

  return (
    <MentionChip
      attrs={attrs}
      label={title || mentionFallbackLabel(attrs)}
      leading={<ChipEmoji emoji={post?.team?.emoji ?? attrs.emoji ?? "#"} />}
      status={statusOf(post, details)}
    />
  );
};

const AgentConversationMention = ({ attrs, id }: ResolvedMentionProps) => {
  const [conversation, details] = useQuery(queries.ai.conversation({ id }));

  return (
    <MentionChip
      attrs={attrs}
      label={conversation?.title || mentionFallbackLabel(attrs)}
      leading={<Blobatar id={id} size={AVATAR_SIZE} />}
      status={statusOf(conversation, details)}
    />
  );
};

const AppMention = ({ attrs }: { attrs: MentionNodeAttrs }) => {
  const { byInstallId } = useInstalledApps();
  const app = attrs.id === null ? undefined : byInstallId(attrs.id);

  return (
    <MentionChip
      attrs={attrs}
      label={mentionFallbackLabel(attrs)}
      leading={
        <ChipGlyph>
          <AppMark src={app?.iconUrl} imageTransformedAt={app?.iconTransformedAt} size="chip" />
        </ChipGlyph>
      }
    />
  );
};

export const ContentMention = ({ attrs }: { attrs: MentionNodeAttrs }) => {
  const { id } = attrs;
  if (attrs.itemType === "reintersect") {
    return (
      <MentionChip
        attrs={attrs}
        label={mentionFallbackLabel(attrs)}
        leading={
          <ChipGlyph>
            <ReintersectGlyph size={AVATAR_SIZE} />
          </ChipGlyph>
        }
      />
    );
  }
  if (attrs.itemType === "app") return <AppMention attrs={attrs} />;
  if (id === null) return <StaticMention attrs={attrs} />;
  if (attrs.itemType === "person") return <PersonMention attrs={attrs} id={id} />;
  if (attrs.itemType === "circle") return <CircleMention attrs={attrs} id={id} />;
  if (attrs.itemType === "post") return <PostMention attrs={attrs} id={id} />;
  if (attrs.itemType === "agentConversation") {
    return <AgentConversationMention attrs={attrs} id={id} />;
  }

  return <StaticMention attrs={attrs} />;
};

export const renderContentMention = (attrs: MentionNodeAttrs) => <ContentMention attrs={attrs} />;
