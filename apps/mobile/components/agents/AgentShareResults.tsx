import type { QueryResultType } from "@reintersect/database/zero";
import type { StagedShare } from "@/components/agents/agentShareOptions";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { ShareResultGroup } from "@/components/agents/AgentShareRows";
import {
  alreadySharedMatches,
  searchTerms,
  shareableCircles,
  shareablePeople,
} from "@/components/agents/agentShareOptions";
import { ListError } from "@/components/ListError";

type Conversation = NonNullable<QueryResultType<typeof queries.ai.conversation>>;

export interface AgentShareResultsProps {
  search: string;
  conversation: Conversation;
  myMemberId?: string;
  staged: ReadonlyMap<string, StagedShare>;
  onSelect: (entry: StagedShare) => void;
  onRetry: () => void;
}

export const AgentShareResults = ({
  search,
  conversation,
  myMemberId,
  staged,
  onSelect,
  onRetry,
}: AgentShareResultsProps) => {
  const terms = searchTerms(search);
  const [members, memberDetails] = useQuery(queries.orgs.orgMembers({ search: search.trim() }));
  const [circles, circleDetails] = useQuery(queries.circles.myCircles());
  const people = shareablePeople({ members, staged, conversation, myMemberId });
  const teams = shareableCircles({ memberships: circles, staged, conversation, terms });
  const granted = alreadySharedMatches(conversation, terms);

  if (memberDetails.type === "error" || circleDetails.type === "error")
    return (
      <ListError
        message={m.mobile_agent_share_load_failed()}
        action={{ label: m.common_actions_retry(), onPress: onRetry }}
      />
    );
  if (people.length + teams.length + granted.length === 0)
    return memberDetails.type === "complete" ? (
      <Text className="mx-4 mt-6 text-[15px] text-muted-foreground leading-5">
        {m.agents_share_no_results()}
      </Text>
    ) : null;
  return (
    <>
      <ShareResultGroup title={m.common_labels_circles()} entries={teams} onSelect={onSelect} />
      <ShareResultGroup title={m.common_labels_people()} entries={people} onSelect={onSelect} />
      <ShareResultGroup title={m.agents_share_already_has_access()} entries={granted} granted />
    </>
  );
};
