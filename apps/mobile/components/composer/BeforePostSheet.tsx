import type { Href } from "expo-router";
import type { RefObject } from "react";
import type { GlassSheetHandle } from "@/components/native/GlassSheet";
import type { BeforePost } from "./useBeforePost";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Gavel, MessageSquareText, Phone } from "lucide-react-native";
import { useRef } from "react";
import { ScrollView, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { GlassSheet, useGlassSheetHandle } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { captureMobileEvent } from "@/lib/analytics";

const SectionHeader = ({ title }: { title: string }) => (
  <Text
    accessibilityRole="header"
    className="px-4 pt-3 pb-1 text-footnote text-muted-foreground uppercase"
  >
    {title}
  </Text>
);

export interface BeforePostSheetProps {
  readonly sheetRef: RefObject<GlassSheetHandle | null>;
  readonly beforePost: BeforePost;
  readonly teamId: string | undefined;
  readonly onOpen: (path: Href) => void;
}

export const BeforePostSheet = ({ sheetRef, beforePost, teamId, onOpen }: BeforePostSheetProps) => {
  const { open, close } = useGlassSheetHandle(sheetRef);
  const pendingPathRef = useRef<Href | null>(null);
  const { decisions, owners, similar } = beforePost;

  const openPath = (path: Href) => {
    pendingPathRef.current = path;
    close();
  };

  const trackSettled = (kind: "decision" | "owner") =>
    captureMobileEvent("before_post_clicked", { kind, target_circle_id: teamId });

  return (
    <GlassSheet
      open={open}
      onClose={close}
      onDismiss={() => {
        const path = pendingPathRef.current;
        pendingPathRef.current = null;
        if (path !== null) onOpen(path);
      }}
      testID="beforePostSheet"
    >
      <ScrollView>
        {decisions.length > 0 ? (
          <View>
            <SectionHeader title={m.composer_before_post_settled()} />
            {decisions.map((decision) =>
              decision.kind === "decision" ? (
                <ListRow
                  key={decision.decisionId}
                  title={decision.title}
                  leading={<Icon icon={Gavel} size={18} />}
                  chevron
                  onPress={() => {
                    trackSettled("decision");
                    openPath(`/conversation/${decision.postId}`);
                  }}
                />
              ) : (
                <ListRow
                  key={decision.memoryId}
                  title={decision.title}
                  subtitle={decision.sourceLabel ?? undefined}
                  leading={<Icon icon={Phone} size={18} tone="secondary" />}
                />
              ),
            )}
          </View>
        ) : null}
        {owners.length > 0 ? (
          <View>
            <SectionHeader title={m.composer_before_post_people()} />
            {owners.map((owner) => (
              <ListRow
                key={owner.memberId}
                title={owner.name}
                subtitle={owner.fact}
                size="regular"
                leading={<AvatarWrapper memberId={owner.memberId} className="size-7" />}
                chevron
                onPress={() => {
                  trackSettled("owner");
                  openPath(`/person/${owner.memberId}`);
                }}
              />
            ))}
          </View>
        ) : null}
        {similar.length > 0 ? (
          <View>
            <SectionHeader
              title={m.composer_similar_conversations_count({ count: similar.length })}
            />
            {similar.map((hit, rank) => (
              <ListRow
                key={hit.id}
                testID={`similarConversation-${hit.id}`}
                title={
                  hit.titleWithoutMarkdown ||
                  hit.betterTitle ||
                  m.common_labels_untitled_conversation()
                }
                subtitle={
                  hit.circle.emoji ? `${hit.circle.emoji} ${hit.circle.name}` : hit.circle.name
                }
                size="regular"
                leading={<Icon icon={MessageSquareText} size={18} tone="secondary" />}
                chevron
                onPress={() => {
                  captureMobileEvent("similar_conversation_opened", {
                    rank,
                    ranking_score: hit._rankingScore,
                    result_count: similar.length,
                    target_circle_id: teamId,
                    weighted_ranking_score: hit._federation?.weightedRankingScore,
                  });
                  openPath(`/conversation/${hit.id}`);
                }}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </GlassSheet>
  );
};
