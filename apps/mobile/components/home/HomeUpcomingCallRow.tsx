import type { CallRsvp, UpcomingCall, UpcomingEntry } from "@/components/home/upcomingCalls";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Button, cn, Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { ChevronsUpDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { CallGlyph } from "@/components/calls/CallCardRow";
import { joinCall } from "@/components/calls/joinCall";
import { ExternalAuthorChip } from "@/components/connect/ExternalAuthorChip";
import { describeCall, isJoinable } from "@/components/home/upcomingCalls";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";

const RSVP_RESPONSES: ReadonlyArray<CallRsvp> = ["going", "maybe", "declined"];
const RSVP_LABELS = {
  declined: m.calls_recap_rsvp_declined(),
  going: m.calls_recap_rsvp_going(),
  maybe: m.calls_recap_rsvp_maybe(),
  pending: m.calls_recap_rsvp_pending(),
} satisfies Record<CallRsvp | "pending", string>;

interface RsvpMenuProps {
  callId: string;
  rsvp: CallRsvp | null;
}

const RsvpMenu = ({ callId, rsvp }: RsvpMenuProps) => {
  const zero = useZero();
  const label = RSVP_LABELS[rsvp ?? "pending"];
  const items: NativeDropdownItem[] = RSVP_RESPONSES.map((response) => ({
    label: RSVP_LABELS[response],
    onPress: () => {
      if (response === rsvp) return;
      haptics.select();
      runMutation(zero.mutate(mutators.calls.rsvp({ callId, response })));
    },
    icon: response === rsvp ? "check" : undefined,
  }));

  return (
    <NativeDropdown items={items} label={m.calls_recap_rsvp_your_answer()}>
      <View
        accessibilityRole="button"
        accessibilityLabel={`${m.calls_recap_rsvp_your_answer()}, ${label}`}
        className="min-h-11 flex-row items-center gap-1 pl-2"
      >
        <Text
          className={cn(
            "text-subhead",
            rsvp === null ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {label}
        </Text>
        <Icon icon={ChevronsUpDown} size={14} tone={rsvp === null ? "label" : "secondary"} />
      </View>
    </NativeDropdown>
  );
};

export interface HomeUpcomingCallRowProps {
  entry: UpcomingEntry;
  nowMs: number;
  myMemberId: string;
}

const viewerInvitation = (call: UpcomingCall, myMemberId: string) =>
  call.participants.find(
    ({ memberId, invitedAt }) => memberId === myMemberId && invitedAt !== null,
  );

const CallTrailing = ({ entry, nowMs, myMemberId }: HomeUpcomingCallRowProps) => {
  const { call } = entry;
  const invitation = entry.kind === "call" ? viewerInvitation(entry.call, myMemberId) : undefined;
  const teamSlug = call.team?.slug;

  const { postId } = call;

  if (teamSlug !== undefined && postId !== null && isJoinable(call, nowMs)) {
    return (
      <Button
        size="sm"
        onPress={() => void joinCall({ callId: call.id, postId, source: "home", teamSlug })}
      >
        <Text>{m.calls_recap_join()}</Text>
      </Button>
    );
  }
  if (invitation) return <RsvpMenu callId={call.id} rsvp={invitation.rsvp} />;
  return null;
};

export const HomeUpcomingCallRow = ({ entry, nowMs, myMemberId }: HomeUpcomingCallRowProps) => {
  const { call } = entry;
  const router = useRouter();
  const [pressed, setPressed] = useState(false);
  const { title, subtitle } = describeCall(call, nowMs);

  return (
    <View
      testID={`upcomingCall-${call.id}`}
      className={cn("min-h-[52px] flex-row items-center gap-3 pr-4", pressed && "bg-accent")}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={subtitle === "" ? title : `${title}, ${subtitle}`}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={() => {
          if (call.postId === null) return;

          router.push({
            pathname: "/conversation/[id]",
            params: { id: call.postId, call: call.id },
          });
        }}
        className="min-w-0 flex-1 flex-row items-center gap-3 py-2 pl-4"
      >
        <CallGlyph state={call.status === "live" ? "live" : "scheduled"} />
        <View className="min-w-0 flex-1">
          <View className="min-w-0 flex-row items-center gap-1.5">
            <Text numberOfLines={1} className="min-w-0 shrink text-body">
              {title}
            </Text>
            {entry.kind === "mirror" ? (
              <View className="max-w-[45%] shrink-0">
                <ExternalAuthorChip
                  workspaceName={entry.call.originWorkspaceName}
                  peerKind="reintersect"
                />
              </View>
            ) : null}
          </View>
          {subtitle === "" ? null : (
            <WordFitText
              text={subtitle}
              numberOfLines={1}
              className="text-muted-foreground text-subhead tabular-nums"
            />
          )}
        </View>
      </Pressable>
      <CallTrailing entry={entry} nowMs={nowMs} myMemberId={myMemberId} />
    </View>
  );
};
