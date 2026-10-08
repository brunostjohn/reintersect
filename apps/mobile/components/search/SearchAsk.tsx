import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { AgentProviderNotice } from "@/components/agents/AgentProviderNotice";
import { Blobatar } from "@/components/Blobatar";
import { ListRow } from "@/components/native/ListRow";
import { useAskAgent } from "@/components/search/useAskAgent";
import { useAgentNoun } from "@/hooks/useAgentNoun";

const ASK_AGENT_BLOBATAR_ID = "ask-the-agent";

export const SearchAsk = ({ query }: { query: string }) => {
  const agentNoun = useAgentNoun();
  const { ask, available, notice } = useAskAgent(query);

  return (
    <View className="pt-3">
      {available ? (
        <ListRow
          testID="searchAskAgent"
          title={m.palette_ask_agent_with_query({ noun: agentNoun.lower, query })}
          tone="label"
          leading={<Blobatar id={ASK_AGENT_BLOBATAR_ID} size={28} />}
          onPress={ask}
        />
      ) : null}
      {notice ? <AgentProviderNotice {...notice} /> : null}
    </View>
  );
};
