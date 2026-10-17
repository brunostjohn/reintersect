import type { Href } from "expo-router";
import type { RefObject } from "react";
import type { GlassSheetHandle } from "@/components/native/GlassSheet";
import type { BeforePost } from "./useBeforePost";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Gavel, MessageSquareText, Phone } from "lucide-react-native";
import { useRef } from "react";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GlassSheet, useGlassSheetHandle } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { captureMobileEvent } from "@/lib/analytics";
import { type BeforePostSection, beforePostEstimate, beforePostItems } from "./beforePostItems";

const BEFORE_POST_ROW_ESTIMATE = 52;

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
  const items = beforePostItems({ decisions, owners, similar });
  const sectionTitles: Record<BeforePostSection, () => string> = {
    settled: m.composer_before_post_settled,
    people: m.composer_before_post_people,
    similar: () => m.composer_similar_conversations_count({ count: similar.length }),
  };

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
      <FitSheetList
        data={items}
        estimate={beforePostEstimate(items)}
        estimatedItemSize={BEFORE_POST_ROW_ESTIMATE}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        renderItem={({ item }) =>
          Match.value(item).pipe(
            Match.discriminatorsExhaustive("kind")({
              header: ({ section }) => <SectionHeader title={sectionTitles[section]()} />,
              decision: ({ decision }) =>
                decision.kind === "decision" ? (
                  <ListRow
                    title={decision.title}
                    leading={<Icon icon={Gavel} size={18} />}
                    chevron
                    onPress={() => {
                      trackSettled("decision");
                      openPath(`/conversation/${decision.postId}`);
                    }}
                  />
                ) : null,
              memory: ({ decision }) => (
                <ListRow
                  title={decision.title}
                  subtitle={
                    decision.kind === "call" ? (decision.sourceLabel ?? undefined) : undefined
                  }
                  leading={<Icon icon={Phone} size={18} tone="secondary" />}
                />
              ),
              owner: ({ owner }) => (
                <ListRow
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
              ),
              similar: ({ hit, rank }) => (
                <ListRow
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
              ),
            }),
          )
        }
      />
    </GlassSheet>
  );
};
