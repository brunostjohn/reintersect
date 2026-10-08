import type { CallDetail } from "@/components/calls/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { CALL_INVITEES_MAX } from "@reintersect/zero/mutations";
import { captureException } from "@sentry/react-native";
import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import {
  CallGuestEmailsGroup,
  CallMembersGroup,
} from "@/components/calls/schedule/CallInviteesGroups";
import { useGuestEmails } from "@/components/calls/schedule/useGuestEmails";
import { SheetHeader } from "@/components/native/SheetHeader";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";

const TOO_MANY_ERROR = m.calls_invite_error_too_many({ max: CALL_INVITEES_MAX });

export interface InviteCallFormProps {
  call: CallDetail;
}

export const InviteCallForm = ({ call }: InviteCallFormProps) => {
  const z = useZero();
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const [reference] = useQuery(queries.calls.reference({ callId: call.id }));
  const [memberIds, setMemberIds] = useState<ReadonlyArray<string>>([]);
  const [pending, setPending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const guests = useGuestEmails(new Set(call.invites.map(({ email }) => email.toLowerCase())));
  const excluded = new Set([
    myMemberId,
    ...call.participants.flatMap(({ memberId }) => (memberId === null ? [] : [memberId])),
  ]);
  const nothingSelected =
    memberIds.length === 0 && guests.emails.length === 0 && guests.input.trim() === "";

  const submit = async () => {
    const chips = guests.commit();
    const emails = chips.filter(({ status }) => status === "valid").map(({ email }) => email);

    if (chips.some(({ status }) => status === "rejected")) return;
    if (memberIds.length + emails.length === 0) return;
    if (memberIds.length > CALL_INVITEES_MAX || emails.length > CALL_INVITEES_MAX) return;

    setPending(true);

    const { server } = z.mutate(
      mutators.calls.invite({
        callId: call.id,
        members: memberIds.map((memberId) => ({ participantId: createId(), memberId })),
        emails: emails.map((email) => ({ inviteId: createId(), email })),
      }),
    );
    const result = await server.catch((error: unknown) => {
      captureException(error);
      return { type: "error" as const };
    });

    setPending(false);

    if (result.type === "error") {
      showToast({ kind: "error", title: m.calls_invite_failed() });
      return;
    }

    showToast({ kind: "success", title: m.calls_invite_sent() });
    router.back();
  };

  return (
    <View testID="inviteCallScreen" className="flex-1 bg-elevated">
      <Stack.Screen options={{ gestureEnabled: !pending, scrollEdgeEffects: { top: "hidden" } }} />
      <SheetHeader
        title={m.common_labels_invite_people()}
        cancel={{
          label: m.common_actions_cancel(),
          onPress: () => router.back(),
          disabled: pending,
        }}
        confirm={{
          label: m.calls_invite_submit(),
          onPress: () => void submit(),
          disabled: pending || nothingSelected,
          testID: "inviteCallSubmit",
        }}
      />
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName="pb-12"
      >
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-[21px]">
          {m.calls_invite_description()}
        </Text>
        {reference?.team ? (
          <CallMembersGroup
            header={m.calls_invite_members_label()}
            emptyMessage={m.mobile_calls_members_picker_empty()}
            teamSlug={reference.team.slug}
            memberIds={memberIds}
            excludedMemberIds={excluded}
            disabled={pending}
            onChange={setMemberIds}
          />
        ) : null}
        <CallGuestEmailsGroup
          header={m.calls_invite_emails_label()}
          guests={guests}
          disabled={pending}
          tooManyError={TOO_MANY_ERROR}
          scrollRef={scrollRef}
        />
      </ScrollView>
    </View>
  );
};
