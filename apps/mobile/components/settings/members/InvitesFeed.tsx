import type { ReactElement } from "react";
import type { InviteFeedItem } from "./types";
import { m } from "@reintersect/copy/messages";
import { getWorkspaceInvitesPageQuery, WORKSPACE_INVITES_PAGE_SIZE } from "@reintersect/zero";
import { Duration, Match } from "effect";
import { useNow } from "@/components/calls/useNow";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { InviteListRow } from "./InviteListRow";
import { inviteListItems, listLoadState } from "./memberListItems";
import {
  SettingsListEmpty,
  SettingsListErrorRow,
  SettingsListMessage,
  SettingsListRowSkeleton,
} from "./SettingsListStates";
import { SettingsVirtualList } from "./SettingsVirtualList";
import { useInviteMutations } from "./useInviteMutations";

const EXPIRY_TICK_MS = Duration.toMillis(Duration.minutes(1));

export interface InvitesFeedProps {
  term: string;
  header: ReactElement;
  expectedCount: number | undefined;
  onRetry: () => void;
  onClearSearch: () => void;
}

export const InvitesFeed = ({
  term,
  header,
  expectedCount,
  onRetry,
  onClearSearch,
}: InvitesFeedProps) => {
  const now = useNow(EXPIRY_TICK_MS);
  const invites = useInviteMutations();
  const page = useGrowPagination({
    pageSize: WORKSPACE_INVITES_PAGE_SIZE,
    query: (limit) =>
      getWorkspaceInvitesPageQuery({
        search: term || undefined,
        dir: "backward",
        limit,
        start: null,
      }),
  });
  const rows = page.rows ?? [];
  const state = listLoadState({ detailsType: page.details.type, count: rows.length });
  const items = inviteListItems({
    rows,
    state,
    expectedCount: term.length > 0 ? undefined : expectedCount,
    errorMessage: m.settings_workspace_invites_load_failed(),
  });

  const empty =
    term.length > 0 ? (
      <SettingsListMessage
        title={m.settings_workspace_invites_search_empty({ query: term })}
        action={m.common_actions_clear_search()}
        onAction={onClearSearch}
      />
    ) : (
      <SettingsListEmpty
        title={m.settings_workspace_invites_empty_title()}
        body={m.settings_workspace_invites_empty_body()}
      />
    );

  return (
    <SettingsVirtualList<InviteFeedItem>
      testID="settingsInvitesList"
      label={m.settings_workspace_members_filter_pending()}
      items={items}
      header={header}
      empty={state === "ready" ? empty : null}
      loadingMore={page.growing}
      extraData={now}
      onEndReached={page.requestMore}
      renderRow={(item) =>
        Match.value(item).pipe(
          Match.discriminatorsExhaustive("kind")({
            invite: ({ invitation }) => (
              <InviteListRow
                invitation={invitation}
                now={now}
                onResend={invites.resendInvite}
                onCancel={invites.cancelInvite}
              />
            ),
            skeleton: ({ index }) => (
              <SettingsListRowSkeleton
                index={index}
                round={false}
                label={m.settings_workspace_members_filter_pending()}
              />
            ),
            error: ({ message }) => <SettingsListErrorRow message={message} onRetry={onRetry} />,
          }),
        )
      }
    />
  );
};
