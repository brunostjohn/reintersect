import type { CallRsvpGroup, CallRsvpResponse } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { CallFaces } from "@/components/calls/CallFaces";
import { CALL_RSVP_LABELS } from "@/components/calls/callPeople";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { haptics } from "@/lib/haptics";

const RESPONSES: readonly CallRsvpResponse[] = ["going", "maybe", "declined"];

const RSVP_FACE_SIZE = 18;

const CHOSEN_TONES: Record<CallRsvpResponse, { surface: string; label: string }> = {
  declined: {
    label: "text-red-700 dark:text-red-300",
    surface: "bg-red-500/15 dark:bg-red-400/15",
  },
  going: {
    label: "text-emerald-700 dark:text-emerald-300",
    surface: "bg-emerald-500/15 dark:bg-emerald-400/15",
  },
  maybe: {
    label: "text-amber-800 dark:text-amber-200",
    surface: "bg-amber-400/20 dark:bg-amber-300/15",
  },
};

export interface CallRsvpChoicesProps {
  value: CallRsvpResponse | null;
  onChange: (response: CallRsvpResponse) => void;
}

export const CallRsvpChoices = ({ value, onChange }: CallRsvpChoicesProps) => (
  <View
    testID="callRsvpChoices"
    accessibilityLabel={m.calls_recap_rsvp_your_answer()}
    className="shrink-0 flex-row items-center rounded-md border border-border/70 p-0.5"
  >
    {RESPONSES.map((response) => {
      const chosen = value === response;

      return (
        <Pressable
          key={response}
          accessibilityRole="button"
          accessibilityState={{ selected: chosen }}
          onPress={guardMenuPress(() => {
            if (chosen) return;
            haptics.select();
            onChange(response);
          })}
          className={cn(
            "h-8 justify-center rounded-[4px] px-3 active:bg-muted/50",
            chosen && CHOSEN_TONES[response].surface,
          )}
        >
          <Text
            className={cn(
              "text-xs",
              chosen ? cn("font-medium", CHOSEN_TONES[response].label) : "text-muted-foreground",
            )}
          >
            {CALL_RSVP_LABELS[response]}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

export interface CallRsvpSummaryProps {
  groups: readonly CallRsvpGroup[];
}

export const CallRsvpSummary = ({ groups }: CallRsvpSummaryProps) => (
  <View
    accessibilityLabel={m.calls_recap_rsvp_whos_coming()}
    className="min-w-0 flex-row flex-wrap items-center gap-x-2.5 gap-y-1.5"
  >
    {groups.map((group) => (
      <View
        key={group.key}
        accessible
        accessibilityLabel={`${group.label} ${group.people.length}: ${group.people.map(({ name }) => name).join(", ")}`}
        className="flex-row items-center gap-1.5"
      >
        <CallFaces
          people={group.people}
          dimmed={group.key === "declined"}
          size={RSVP_FACE_SIZE}
          ring="card"
        />
        <Text
          className={cn(
            "text-xs tabular-nums",
            group.key === "going" ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {`${group.label} ${group.people.length}`}
        </Text>
      </View>
    ))}
  </View>
);
