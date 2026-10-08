import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { CALL_NOTE_MAX_LENGTH, CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { captureException } from "@sentry/react-native";
import { Duration } from "effect";
import { Stack, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { DEFAULT_CALL_DURATION_MINUTES } from "@/components/calls/callFormat";
import {
  CallGuestEmailsGroup,
  CallMembersGroup,
} from "@/components/calls/schedule/CallInviteesGroups";
import { CallWhenGroup } from "@/components/calls/schedule/CallWhenGroup";
import {
  deviceTimeZone,
  deviceTimeZoneName,
  nextQuarterHour,
  normalizeCallTitle,
  SCHEDULE_CALL_ERRORS,
  type ScheduleCallInvalidReason,
  validateScheduleCall,
} from "@/components/calls/schedule/scheduleCallFields";
import { useGuestEmails } from "@/components/calls/schedule/useGuestEmails";
import { useSheetKeyboardSettle } from "@/components/calls/schedule/useSheetKeyboardSettle";
import { useNow } from "@/components/calls/useNow";
import { FormField } from "@/components/native/FormField";
import { SheetToolbar } from "@/components/native/SheetToolbar";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { TextField } from "@/components/native/TextField";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(30));

export interface ScheduleCallFormProps {
  postId: string;
}

export const ScheduleCallForm = ({ postId }: ScheduleCallFormProps) => {
  const z = useZero();
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const [post] = useQuery(queries.posts.reference({ postId }));
  const nowMs = useNow(NOW_TICK_MS);
  const [chosenStartMs, setChosenStartMs] = useState<number | null>(null);
  const startMs = chosenStartMs ?? nextQuarterHour(nowMs);
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_CALL_DURATION_MINUTES);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [memberIds, setMemberIds] = useState<ReadonlyArray<string>>([]);
  const [reason, setReason] = useState<ScheduleCallInvalidReason>();
  const [pending, setPending] = useState(false);
  const guests = useGuestEmails();
  const scrollRef = useRef<ScrollView>(null);
  const scrollClearance = useHeaderHeight() + SCROLL_EDGE_CLEARANCE;
  const keyboardSettle = useSheetKeyboardSettle(scrollRef);
  const [membersY, setMembersY] = useState<number>();
  const pastTime = chosenStartMs !== null && chosenStartMs <= nowMs;
  const conversationTitle =
    plainTextFromContent(post?.title as JSONContent | undefined).trim() ||
    m.calls_schedule_name_placeholder();
  const teamId = post?.teamId;

  const failed = (failure: "past_time" | "mutation") => {
    if (teamId === undefined) return;
    captureMobileEvent("call_schedule_failed", {
      post_id: postId,
      target_circle_id: teamId,
      reason: failure,
    });
  };

  const submit = async () => {
    const submittedAt = Date.now();
    const scheduledFor = chosenStartMs ?? nextQuarterHour(submittedAt);
    const chips = guests.commit();
    const emails = chips.filter(({ status }) => status === "valid").map(({ email }) => email);
    const invalid = validateScheduleCall({
      startMs: scheduledFor,
      inviteEmailCount: emails.length,
      nowMs: submittedAt,
    });

    setReason(invalid);
    if (invalid === "past_time") failed(invalid);
    if (invalid !== undefined || teamId === undefined) return;
    if (chips.some(({ status }) => status === "rejected")) return;

    setPending(true);

    const trimmedNote = note.trim();
    const { client, server } = z.mutate(
      mutators.calls.create({
        callId: createId(),
        postId,
        teamId,
        mode: "scheduled",
        scheduledFor,
        durationMinutes,
        timeZone: deviceTimeZone(),
        title: normalizeCallTitle(title),
        note: trimmedNote === "" ? undefined : trimmedNote,
        invitees: memberIds.map((memberId) => ({ participantId: createId(), memberId })),
        inviteEmails: emails,
      }),
    );
    const result = await client.catch((error: unknown) => {
      captureException(error);
      return { type: "error" as const };
    });

    setPending(false);

    if (result.type === "error") {
      failed("mutation");
      showToast({ kind: "error", title: m.calls_schedule_failed() });
      return;
    }

    haptics.success();
    router.back();
    void server.then((settled) => {
      if (settled.type !== "error") return;
      failed("mutation");
      showToast({ kind: "error", title: m.calls_schedule_failed() });
    }, captureException);
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !pending }} />
      <SheetToolbar
        cancel={{
          label: m.common_actions_cancel(),
          onPress: () => router.back(),
          disabled: pending,
        }}
        confirm={{
          label: m.calls_schedule_submit(),
          onPress: () => void submit(),
          disabled: pending || pastTime || teamId === undefined,
          testID: "scheduleCallSubmit",
        }}
      />
      <ScrollView
        ref={scrollRef}
        testID="scheduleCallScreen"
        className="flex-1 bg-elevated"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        scrollEventThrottle={16}
        onScroll={keyboardSettle.onScroll}
        onLayout={keyboardSettle.onLayout}
        onContentSizeChange={keyboardSettle.onContentSizeChange}
        contentContainerClassName="pb-12"
      >
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-[21px]">
          {m.calls_schedule_description()}
        </Text>
        <FormField label={m.calls_schedule_name_label()}>
          <TextField
            testID="scheduleCallTitleInput"
            value={title}
            onChangeText={setTitle}
            placeholder={conversationTitle}
            accessibilityLabel={m.calls_schedule_name_label()}
            maxLength={CALL_TITLE_MAX_LENGTH}
            autoCapitalize="sentences"
            returnKeyType="done"
            editable={!pending}
          />
        </FormField>
        <CallWhenGroup
          startMs={startMs}
          minMs={nowMs}
          onChange={(next) => {
            setChosenStartMs(next);
            setReason(undefined);
          }}
          durationMinutes={durationMinutes}
          onDurationChange={setDurationMinutes}
          error={pastTime || reason === "past_time" ? SCHEDULE_CALL_ERRORS.past_time : undefined}
          timeZoneNote={m.calls_schedule_time_zone_note({ zone: deviceTimeZoneName() })}
        />
        {post?.team ? (
          <View onLayout={(event) => setMembersY(event.nativeEvent.layout.y)}>
            <CallMembersGroup
              header={m.calls_schedule_members_label()}
              emptyMessage={m.mobile_calls_schedule_members_empty()}
              teamSlug={post.team.slug}
              memberIds={memberIds}
              excludedMemberIds={new Set([myMemberId])}
              disabled={pending}
              onChange={setMemberIds}
            />
          </View>
        ) : null}
        <CallGuestEmailsGroup
          header={m.calls_schedule_emails_label()}
          note={m.calls_schedule_emails_note()}
          guests={guests}
          disabled={pending}
          tooManyError={SCHEDULE_CALL_ERRORS.too_many_emails}
          scrollRef={scrollRef}
          scrollTopClearance={scrollClearance}
          scrollTargetY={membersY}
        />
        <FormField label={m.calls_schedule_note_label()}>
          <TextField
            testID="scheduleCallNoteInput"
            value={note}
            onChangeText={setNote}
            placeholder={m.calls_schedule_note_placeholder()}
            accessibilityLabel={m.calls_schedule_note_label()}
            maxLength={CALL_NOTE_MAX_LENGTH}
            editable={!pending}
            multiline
          />
        </FormField>
      </ScrollView>
    </>
  );
};
