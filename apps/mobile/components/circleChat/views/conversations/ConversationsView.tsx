import type { CircleChatConversationRow } from "@reintersect/zero";
import type { StatusChip } from "@/components/chat/model/types";
import type { CircleViewScope } from "@/components/circleChat/views/shared/CircleViewPane";
import type { ConversationListItem, ConversationRowActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { CONVERSATIONS_PAGE_SIZE, queries } from "@reintersect/zero";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { useMemo, useState } from "react";
import { circleStatusOption, conversationCard } from "@/components/chat/model/cardRows";
import { ConversationCorrectionSheets } from "@/components/circleChat/corrections/ConversationCorrectionSheets";
import { useConversationCorrections } from "@/components/circleChat/corrections/useConversationCorrections";
import { useCircleNeedsMe } from "@/components/circleChat/useCircleNeedsMe";
import { useOpenCircleConversation } from "@/components/circleChat/useOpenCircleConversation";
import { rowItemCache } from "@/components/circleChat/views/shared/rowItemCache";
import { StatusWhySheet } from "@/components/circleChat/views/shared/StatusWhySheet";
import { useConversationPages } from "@/components/circleChat/views/shared/useConversationPages";
import { useConversationPublicLinks } from "@/components/circleChat/views/shared/useConversationPublicLinks";
import { useViewClock } from "@/components/circleChat/views/shared/useViewClock";
import { ViewList } from "@/components/circleChat/views/shared/ViewList";
import { ViewSearchBar } from "@/components/circleChat/views/shared/ViewSearchBar";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { useMyMemberId } from "@/lib/member";
import { ConversationRow } from "./ConversationRow";
import { ConversationsEmpty } from "./ConversationsEmpty";
import { ConversationsFilterSheet } from "./ConversationsFilterSheet";
import { ConversationsToolbar } from "./ConversationsToolbar";
import { chatReadAt } from "./conversationPeople";
import {
  conversationsEmptyKind,
  conversationsFilterCount,
  conversationsListArgs,
  NO_CONVERSATIONS_FILTERS,
  startOfWeek,
} from "./conversationsFilters";
import { useConversationRowMenu } from "./useConversationRowMenu";
import { useConversationsFilters } from "./useConversationsFilters";

const CONVERSATION_ROW_ESTIMATE = 72;

export interface ConversationsViewProps {
  scope: CircleViewScope;
}

export const ConversationsView = ({ scope }: ConversationsViewProps) => {
  const { teamId, teamSlug, membership } = scope;
  const viewerId = useMyMemberId();
  const { filters, setFilters, setQuery, searchRef } = useConversationsFilters();
  const [since] = useState(() => startOfWeek(Date.now()));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [why, setWhy] = useState<StatusChip | null>(null);
  const [itemOf] = useState(() => rowItemCache<CircleChatConversationRow, ConversationListItem>());
  const needsMe = useCircleNeedsMe(teamId);
  const [statusRows] = useQuery(queries.circleChat.statuses({ teamId }));
  const pages = useConversationPages({
    args: conversationsListArgs({ teamId, filters, since }),
    pageSize: CONVERSATIONS_PAGE_SIZE,
  });
  const now = useViewClock(pages.rows);
  const publicLinks = useConversationPublicLinks(teamId);
  const menu = useConversationRowMenu({
    teamSlug,
    circleMode: membership?.notificationMode,
    rows: pages.rows,
  });
  const writable = useCircleWritable();
  const corrections = useConversationCorrections({ teamId, writable });
  const openConversation = useOpenCircleConversation(teamId);
  const readAt = chatReadAt(
    membership === undefined ? null : teamMemberReadState(membership).chatReadEntryId,
  );
  const statuses = Array.map(statusRows, circleStatusOption);
  const items = useMemo(() => {
    const key = `${viewerId}:${teamSlug}:${now}:${readAt}`;

    return Array.map(pages.rows, (row) =>
      itemOf({
        row,
        key,
        build: (source) => ({
          card: {
            ...conversationCard(source, { viewerId, teamSlug, now }),
            unread: readAt !== null && source.lastMessageAt > readAt,
          },
          row: source,
          hasDecision: source.post?.currentDecisionId != null,
        }),
      }),
    );
  }, [itemOf, pages.rows, viewerId, teamSlug, now, readAt]);
  const correctionItems = corrections.itemsFor;
  const { arm, armedId, armedMenu, itemsFor: menuItemsFor } = menu;
  const rowActions = useMemo(
    (): ConversationRowActions => ({
      menuItems: ({ card, row, hasDecision }, armedRow) => [
        ...correctionItems({ card, hasDecision }),
        ...menuItemsFor(row, armedRow),
      ],
      open: (postId) => openConversation(postId, "conversations_list"),
      status: setWhy,
      arm,
    }),
    [correctionItems, menuItemsFor, openConversation, arm],
  );
  const rowExtraData = useMemo(
    () => ({ armedId, armedMenu, publicLinks, actions: rowActions, now }),
    [armedId, armedMenu, publicLinks, rowActions, now],
  );

  const empty = () => {
    if (pages.failed) {
      return <ConversationsEmpty kind="error" onRetry={pages.retry} />;
    }
    if (!pages.empty) return null;

    return (
      <ConversationsEmpty
        kind={conversationsEmptyKind(filters)}
        onClearFilters={() => setFilters({ ...NO_CONVERSATIONS_FILTERS, tab: filters.tab })}
      />
    );
  };

  return (
    <>
      <ViewSearchBar
        searchRef={searchRef}
        placeholder={m.circle_chat_views_conversations_search_placeholder()}
        onChangeText={setQuery}
      />
      <ViewList
        testID="circleConversations"
        label={m.circle_chat_views_conversations_list_label()}
        items={pages.failed ? [] : items}
        keyOf={({ card }) => card.postId}
        estimatedItemSize={CONVERSATION_ROW_ESTIMATE}
        header={
          <ConversationsToolbar
            tab={filters.tab}
            needsMe={needsMe}
            onTab={(tab) => setFilters({ ...filters, tab })}
            filterCount={conversationsFilterCount(filters)}
            onFilters={() => setFiltersOpen(true)}
          />
        }
        empty={empty()}
        loadingMore={pages.loadingMore}
        extraData={rowExtraData}
        onEndReached={pages.requestMore}
        renderItem={(item) => (
          <ConversationRow
            item={item}
            publicLink={publicLinks(item.card.postId)}
            now={now}
            armed={armedId === item.card.postId ? armedMenu : null}
            actions={rowActions}
          />
        )}
      />
      <ConversationsFilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        statuses={statuses}
        onChange={setFilters}
      />
      <StatusWhySheet status={why} onClose={() => setWhy(null)} />
      <ConversationCorrectionSheets {...corrections.sheets} />
    </>
  );
};
