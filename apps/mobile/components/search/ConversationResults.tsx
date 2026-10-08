import type { IndexedAuthorKind } from "@reintersect/effect/types";
import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import type { SearchRowAuthor } from "@/components/search/SearchRow";
import type { SearchResultsProps } from "@/components/search/types";
import type { HitOf } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { MessageCircleReply, MessageSquareText } from "lucide-react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { CHAT_ARCHIVE_PROVIDERS } from "@/components/chatArchive/archiveProvider";
import { Icon } from "@/components/native/Icon";
import { circleLabel, fromEpochSeconds, joinContext, shortDate } from "@/components/search/format";
import { SearchRow } from "@/components/search/SearchRow";
import { SearchSection } from "@/components/search/SearchSection";
import { highlightTokens, matchedSnippet } from "@/lib/meilisearch/highlight";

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

export const PostResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const { posts } = sections;
  if (posts.length === 0) return null;

  return (
    <SearchSection title={m.palette_category_conversations()}>
      {posts.map((hit) => {
        const matchesTitle = hit.titleWithoutMarkdown !== "";
        return (
          <SearchRow
            key={hit.id}
            title={highlightTokens({
              text: hit.titleWithoutMarkdown || hit.betterTitle || m.common_labels_untitled_post(),
              matches: matchesTitle ? hit._matchesPosition?.titleWithoutMarkdown : undefined,
            })}
            snippet={matchedSnippet(hit, POST_SNIPPET_FIELDS)}
            {...authorRowProps(hit)}
            leading={<Icon icon={MessageSquareText} />}
            onPress={() => {
              recordSearch({ postId: hit.id, type: "post" });
              open.openPost(hit.id);
            }}
          />
        );
      })}
    </SearchSection>
  );
};

const oneLine = (text: string) => text.replace(/\s+/gu, " ").trim();

const joinedReply = (hit: HitOf<"comments">) =>
  hit.circle?.name !== undefined && hit.post?.id !== undefined;

export const ReplyResults = ({ sections, open, recordSearch }: SearchResultsProps) => {
  const replies = sections.comments.filter(joinedReply);
  if (replies.length === 0) return null;

  return (
    <SearchSection title={m.mobile_search_searchresults_replies()}>
      {replies.map((hit) => (
        <SearchRow
          key={hit.id}
          title={highlightTokens({
            text:
              hit.post.titleWithoutMarkdown ||
              hit.post.betterTitle ||
              m.common_labels_untitled_post(),
          })}
          snippet={
            matchedSnippet(hit, ["contentWithoutMarkdown"]) ??
            highlightTokens({ text: hit.contentWithoutMarkdown })
          }
          {...authorRowProps(hit)}
          leading={<Icon icon={MessageCircleReply} />}
          onPress={() => {
            recordSearch({ postId: hit.postId, type: "post" });
            open.openReply(hit.postId, hit.id, hit.parentId);
          }}
        />
      ))}
    </SearchSection>
  );
};

interface ImportedMessageSectionProps extends SearchResultsProps {
  provider: ChatArchiveProvider;
}

const ImportedMessageSection = ({
  sections,
  open,
  recordSearch,
  provider,
}: ImportedMessageSectionProps) => {
  const messages = Array.filter(sections.importedMessages, (hit) => hit.provider === provider);
  if (messages.length === 0) return null;

  return (
    <SearchSection title={m.chat_archive_entry_title({ provider })}>
      {messages.map((hit) => (
        <SearchRow
          key={hit.id}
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
              open.openChatArchive({ messageId: hit.id, provider, slug: hit.circle.slug });
              return;
            }
            recordSearch({ postId: hit.postId, type: "post" });
            open.openPost(hit.postId);
          }}
        />
      ))}
    </SearchSection>
  );
};

export const ImportedMessageResults = (props: SearchResultsProps) => (
  <>
    {CHAT_ARCHIVE_PROVIDERS.map((provider) => (
      <ImportedMessageSection key={provider} {...props} provider={provider} />
    ))}
  </>
);
