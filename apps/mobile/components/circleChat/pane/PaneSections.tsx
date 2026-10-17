import { View } from "react-native";
import { PostImportOrigin } from "@/components/chatArchive/PostImportOrigin";
import { PostAgentRuns } from "@/components/posts/PostAgentRuns";
import { PostCallsSection } from "@/components/posts/PostCallsSection";
import { PostResources } from "@/components/posts/PostResources";
import { usePost } from "@/components/posts/postContext";
import { PaneAppNotice } from "./PaneAppNotice";
import { usePaneSectionCounts } from "./usePaneSectionCounts";

export interface PaneSectionsProps {
  teamSlug: string;
  revealCallId?: string;
}

export const PaneSections = ({ teamSlug, revealCallId }: PaneSectionsProps) => {
  const { post } = usePost();
  const parts = usePaneSectionCounts({ post, teamSlug });

  return (
    <View className="-mt-2 min-w-0" testID="paneSections">
      <PaneAppNotice />
      {parts.length > 0 ? (
        <View className="-mx-4 mt-4 gap-3">
          <PostResources />
          <PostAgentRuns />
          <PostCallsSection revealCallId={revealCallId} />
        </View>
      ) : null}
      <PostImportOrigin postId={post.id} circleSlug={teamSlug} />
    </View>
  );
};
