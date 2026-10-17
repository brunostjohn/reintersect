import type { IndexedAuthorKind } from "@reintersect/effect/types";
import type { SearchRowAuthor } from "@/components/search/SearchRow";
import type { SearchHitItem, SearchRowContext } from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { MessageCircleReply, MessageSquareText } from "lucide-react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { circleLabel, fromEpochSeconds, joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";
import { rememberConversationCircle } from "@/lib/routeSeeds";

const POST_SNIPPET_FIELDS = [
  "decisionTitle",
  "decisionDocumentText",
  "contentWithoutMarkdown",
  "summaryWithoutMarkdown",
] as const;

interface AuthoredHit {
  author?: { firstName?: string } | null;
  authorKind: IndexedAuthorKind;
  authorName?: string;
  authorWorkspaceName?: string;
  circle?: { emoji?: string | null; name: string };
  createdAt: number;
}

const externalAuthorOf = ({ authorKind, authorName, authorWorkspaceName }: AuthoredHit) => {
  const name = authorName?.trim();
  const workspaceName = authorWorkspaceName?.trim();

  return authorKind === "external" && name && workspaceName
    ? ({ name, workspaceName } satisfies SearchRowAuthor)
    : undefined;
};

const authorRowProps = (hit: AuthoredHit) => {
  const externalAuthor = externalAuthorOf(hit);
  const circle = circleLabel(hit.circle);
  const date = shortDate(fromEpochSeconds(hit.createdAt));

  if (externalAuthor === undefined || circle === undefined) {
    const author = hit.author?.firstName ?? hit.authorName;
    return {
      subtitle: joinContext([
        author && circle ? m.mobile_search_result_context({ author, circle }) : circle,
        date,
      ]),
    };
  }

  return {
    externalAuthor,
    subtitle: joinContext([m.palette_row_post_byline_suffix({ circle }), date]),
  };
};

interface PostResultRowProps {
  item: Extract<SearchHitItem, { kind: "post" }>;
  context: SearchRowContext;
}

export const PostResultRow = ({ item: { hit }, context }: PostResultRowProps) => {
  const matchesTitle = hit.titleWithoutMarkdown !== "";

  return (
    <SearchRow
      title={highlightTokens({
        text: hit.titleWithoutMarkdown || hit.betterTitle || m.common_labels_untitled_post(),
        matches: matchesTitle ? hit._matchesPosition?.titleWithoutMarkdown : undefined,
      })}
      snippet={matchedSnippet(hit, POST_SNIPPET_FIELDS)}
      {...authorRowProps(hit)}
      leading={<Icon icon={MessageSquareText} />}
      onPress={() => {
        context.recordSearch({ postId: hit.id, type: "post" });
        rememberConversationCircle(hit.id, hit.circle);
        context.open.openPost(hit.id);
      }}
      onPressIn={() => context.preloadConversation({ postId: hit.id, teamId: hit.teamId })}
    />
  );
};

interface ReplyResultRowProps {
  item: Extract<SearchHitItem, { kind: "reply" }>;
  context: SearchRowContext;
}

export const ReplyResultRow = ({ item: { hit }, context }: ReplyResultRowProps) => (
  <SearchRow
    title={highlightTokens({
      text:
        hit.post.titleWithoutMarkdown || hit.post.betterTitle || m.common_labels_untitled_post(),
    })}
    snippet={
      matchedSnippet(hit, ["contentWithoutMarkdown"]) ??
      highlightTokens({ text: hit.contentWithoutMarkdown })
    }
    {...authorRowProps(hit)}
    leading={<Icon icon={MessageCircleReply} />}
    onPress={() => {
      context.recordSearch({ postId: hit.postId, type: "post" });
      rememberConversationCircle(hit.postId, hit.circle);
      context.open.openReply(hit.postId, hit.id, hit.parentId);
    }}
    onPressIn={() =>
      context.preloadConversation({ postId: hit.postId, teamId: hit.teamId, replyId: hit.id })
    }
  />
);

const oneLine = (text: string) => text.replace(/\s+/gu, " ").trim();

interface ImportedMessageRowProps {
  item: Extract<SearchHitItem, { kind: "importedMessage" }>;
  context: SearchRowContext;
}

export const ImportedMessageRow = ({
  item: { hit, provider },
  context,
}: ImportedMessageRowProps) => (
  <SearchRow
    titleLines={1}
    title={
      matchedSnippet(hit, ["text"]) ??
      highlightTokens({
        text: oneLine(hit.text) || m.palette_row_slack_message_fallback(),
      })
    }
    subtitle={joinContext([
      m.palette_row_slack_channel({ channel: hit.sourceChannelName }),
      hit.authorName?.trim(),
      shortDate(fromEpochSeconds(hit.createdAt)),
      circleLabel(hit.circle),
      hit.postId === undefined ? undefined : m.palette_row_slack_opened_as_conversation(),
    ])}
    leading={<BrandLogo name={provider} />}
    onPress={() => {
      if (hit.postId === undefined) {
        context.open.openChatArchive({ messageId: hit.id, provider, slug: hit.circle.slug });
        return;
      }
      context.recordSearch({ postId: hit.postId, type: "post" });
      rememberConversationCircle(hit.postId, hit.circle);
      context.open.openPost(hit.postId);
    }}
    onPressIn={() => {
      if (hit.postId !== undefined) {
        context.preloadConversation({ postId: hit.postId, teamId: hit.teamId });
      }
    }}
  />
);
