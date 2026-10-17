import type { ContextOpen } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Duration } from "effect";
import { Pressable, View } from "react-native";
import { useNow } from "@/components/calls/useNow";
import { GlassSheet } from "@/components/native/GlassSheet";
import { MemberSheetSkeleton } from "@/components/profileCard/MemberCard";
import { MemberProfileHeader } from "@/components/profileCard/MemberProfileHeader";
import { useMemberCardData } from "@/components/profileCard/useMemberCardData";
import { DmContextList } from "./DmContextList";
import { useDmContextData } from "./useDmContextData";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(15));

const CONTEXT_DETENTS = ["medium", "large"] as const;

const NOTE_CLASS = "text-[13px] text-muted-foreground leading-5";

interface DmContextBodyProps {
  readonly partnerId: string;
  readonly onOpen: ContextOpen;
}

const DmContextBody = ({ partnerId, onOpen }: DmContextBodyProps) => {
  const nowMs = useNow(NOW_TICK_MS);
  const { state, person, profile } = useMemberCardData(partnerId);
  const { sections, empty, status, retry } = useDmContextData({ partnerId, nowMs });
  const partnerName = person?.user?.firstName ?? "";
  const headerSettled = state !== "loading";

  return (
    <DmContextList
      sections={sections}
      shown={status === "ready" && headerSettled && !empty}
      partnerName={partnerName}
      nowMs={nowMs}
      onOpen={onOpen}
      header={
        <>
          {person === undefined || !headerSettled ? (
            <MemberSheetSkeleton />
          ) : (
            <MemberProfileHeader
              memberId={partnerId}
              person={person}
              profile={profile}
              variant="sheet"
            />
          )}
          <View className="gap-6 px-4 pt-2">
            <Text
              accessibilityRole="header"
              className="font-medium text-foreground text-sm leading-5"
            >
              {partnerName
                ? m.dm_context_title({ name: partnerName })
                : m.dm_context_title_unnamed()}
            </Text>
            {status === "error" ? (
              <View accessibilityRole="alert" className="flex-row flex-wrap items-center gap-x-2">
                <Text className={NOTE_CLASS}>{m.dm_context_load_failed()}</Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={retry}
                  className="active:opacity-70"
                  testID="dmContextRetry"
                >
                  <Text className="font-medium text-[13px] text-foreground/80 leading-5">
                    {m.common_actions_try_again()}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {status === "ready" && headerSettled && empty ? (
              <Text className={NOTE_CLASS}>
                {partnerName
                  ? m.dm_context_empty({ name: partnerName })
                  : m.dm_context_empty_unnamed()}
              </Text>
            ) : null}
          </View>
        </>
      }
    />
  );
};

export interface DmContextSheetProps {
  readonly partnerId: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDismiss: () => void;
  readonly onOpenLink: ContextOpen;
}

export const DmContextSheet = ({
  partnerId,
  open,
  onClose,
  onDismiss,
  onOpenLink,
}: DmContextSheetProps) => (
  <GlassSheet
    open={open}
    onClose={onClose}
    onDismiss={onDismiss}
    detents={CONTEXT_DETENTS}
    underGrabber
    testID="dmContextSheet"
  >
    <DmContextBody partnerId={partnerId} onOpen={onOpenLink} />
  </GlassSheet>
);
