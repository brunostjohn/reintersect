import type { SearchResultsProps } from "@/components/search/types";
import { View } from "react-native";
import { CallResults } from "@/components/search/CallResults";
import { AgentChatResults, DecisionResults, LinkResults } from "@/components/search/ContentResults";
import {
  ImportedMessageResults,
  PostResults,
  ReplyResults,
} from "@/components/search/ConversationResults";
import { CircleResults, PeopleResults } from "@/components/search/DirectoryResults";
import { FileResults } from "@/components/search/FileResults";

export const SearchResults = (props: SearchResultsProps) => (
  <View>
    <CircleResults {...props} />
    <PeopleResults {...props} />
    <PostResults {...props} />
    <ReplyResults {...props} />
    <ImportedMessageResults {...props} />
    <DecisionResults {...props} />
    <FileResults {...props} />
    <CallResults {...props} />
    <LinkResults {...props} />
    <AgentChatResults {...props} />
  </View>
);
