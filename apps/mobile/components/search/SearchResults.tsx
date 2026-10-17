import type { SearchListItem, SearchRowContext } from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { CircleAlert } from "lucide-react-native";
import { EmptyState } from "@/components/EmptyState";
import { CallResultRow } from "@/components/search/CallResults";
import {
  AgentChatResultRow,
  DecisionResultRow,
  LinkResultRow,
} from "@/components/search/ContentResults";
import {
  ImportedMessageRow,
  PostResultRow,
  ReplyResultRow,
} from "@/components/search/ConversationResults";
import { CircleResultRow, PersonResultRow } from "@/components/search/DirectoryResults";
import { FileResultRow } from "@/components/search/FileResults";
import { RecentRow, RecentsTop, SearchActionRow } from "@/components/search/RecentSearches";
import { SearchNoMatches } from "@/components/search/SearchNoMatches";
import { SearchSectionHeader } from "@/components/search/SearchSection";

export interface SearchListRowProps {
  item: SearchListItem;
  context: SearchRowContext;
}

export const SearchListRow = ({ item, context }: SearchListRowProps) =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      sectionHeader: (header) => <SearchSectionHeader item={header} context={context} />,
      circle: (hit) => <CircleResultRow item={hit} context={context} />,
      person: (hit) => <PersonResultRow item={hit} context={context} />,
      post: (hit) => <PostResultRow item={hit} context={context} />,
      reply: (hit) => <ReplyResultRow item={hit} context={context} />,
      importedMessage: (hit) => <ImportedMessageRow item={hit} context={context} />,
      decision: (hit) => <DecisionResultRow item={hit} context={context} />,
      file: (hit) => <FileResultRow item={hit} context={context} />,
      call: (hit) => <CallResultRow item={hit} context={context} />,
      link: (hit) => <LinkResultRow item={hit} context={context} />,
      agentChat: (hit) => <AgentChatResultRow item={hit} context={context} />,
      recentsTop: () => <RecentsTop />,
      recent: ({ target }) => (
        <RecentRow
          target={target}
          onPreloadCircle={context.preloadCircle}
          onPreloadPerson={context.preloadPerson}
          onPreloadConversation={context.preloadConversation}
          onPreloadAgent={context.preloadAgent}
        />
      ),
      action: ({ action }) => <SearchActionRow action={action} />,
      noMatches: () => (
        <SearchNoMatches query={context.query} scope={context.scope} agents={context.agents} />
      ),
      error: () => (
        <EmptyState
          icon={CircleAlert}
          message={m.mobile_home_search_search_couldn_t_search_check()}
          action={{ label: m.common_actions_retry(), onPress: context.onRetry }}
        />
      ),
    }),
  );
