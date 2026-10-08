import type { CallDetail } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { Duration } from "effect";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import { DEFAULT_CALL_DURATION_MINUTES } from "@/components/calls/callFormat";
import { CallWhenGroup } from "@/components/calls/schedule/CallWhenGroup";
import {
  deviceTimeZone,
  deviceTimeZoneName,
  SCHEDULE_CALL_ERRORS,
  validateScheduleCall,
} from "@/components/calls/schedule/scheduleCallFields";
import { useNow } from "@/components/calls/useNow";
import { SheetToolbar } from "@/components/native/SheetToolbar";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(30));

export interface MoveCallFormProps {
  call: CallDetail & { scheduledFor: number };
}

export const MoveCallForm = ({ call }: MoveCallFormProps) => {
  const z = useZero();
  const router = useRouter();
  const initialDuration = call.durationMinutes ?? DEFAULT_CALL_DURATION_MINUTES;
  const [startMs, setStartMs] = useState(call.scheduledFor);
  const [durationMinutes, setDurationMinutes] = useState(initialDuration);
  const nowMs = useNow(NOW_TICK_MS);
  const durationChanged = durationMinutes !== initialDuration;
  const dirty = startMs !== call.scheduledFor || durationChanged;
  const pastTime = dirty && startMs <= nowMs;

  const submit = () => {
    const invalid = validateScheduleCall({ startMs, inviteEmailCount: 0, nowMs: Date.now() });

    if (invalid !== undefined) return;

    if (dirty) {
      runMutation(
        z.mutate(
          mutators.calls.reschedule({
            callId: call.id,
            eventId: createUlid(Date.now()),
            scheduledFor: startMs,
            durationMinutes: durationChanged ? durationMinutes : undefined,
            timeZone: deviceTimeZone(),
          }),
        ),
      );
      haptics.success();
    }

    router.back();
  };

  return (
    <>
      <SheetToolbar
        cancel={{ label: m.common_actions_cancel(), onPress: () => router.back() }}
        confirm={{
          label: m.calls_move_submit(),
          onPress: submit,
          disabled: !dirty || pastTime,
          testID: "moveCallSubmit",
        }}
      />
      <ScrollView
        testID="moveCallScreen"
        className="flex-1 bg-elevated"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="pb-12"
      >
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-[21px]">
          {m.calls_move_description()}
        </Text>
        <CallWhenGroup
          startMs={startMs}
          minMs={Math.min(nowMs, call.scheduledFor)}
          onChange={setStartMs}
          durationMinutes={durationMinutes}
          onDurationChange={setDurationMinutes}
          error={pastTime ? SCHEDULE_CALL_ERRORS.past_time : undefined}
          timeZoneNote={m.calls_schedule_time_zone_note({ zone: deviceTimeZoneName() })}
        />
      </ScrollView>
    </>
  );
};
