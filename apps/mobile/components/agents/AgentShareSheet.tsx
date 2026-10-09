import type { QueryResultType } from "@reintersect/database/zero";
import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { StagedShare } from "@/components/agents/agentShareOptions";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, type queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { Search } from "lucide-react-native";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { AgentShareResults } from "@/components/agents/AgentShareResults";
import {
  PublicLinkShareGroup,
  ShareAccessGroup,
  StagedShares,
} from "@/components/agents/AgentShareRows";
import { stagedShareKey } from "@/components/agents/agentShareOptions";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { ListRow } from "@/components/native/ListRow";
import { NativeSheet } from "@/components/native/NativeSheet";
import { TextField } from "@/components/native/TextField";
import { usePublicLinkSheet } from "@/components/publicLinks/PublicLinkSheetProvider";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { confirmDestructive } from "@/lib/confirm";

type Conversation = NonNullable<QueryResultType<typeof queries.ai.conversation>>;

interface AgentShareSheetProps {
  conversationId: string;
  conversation: Conversation;
  myMemberId?: string;
  canEdit: boolean;
  visible: boolean;
  onClose: () => void;
  onLeft: () => void;
}

export const AgentShareSheet = ({
  conversationId,
  conversation,
  myMemberId,
  canEdit,
  visible,
  onClose,
  onLeft,
}: AgentShareSheetProps) => {
  const zero = useZero();
  const publicLinkSheet = usePublicLinkSheet();
  const afterDismiss = useRef<(() => void) | null>(null);
  const [search, setSearch] = useState("");
  const [staged, setStaged] = useState<ReadonlyMap<string, StagedShare>>(new Map());
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const searching = canEdit && search.trim().length > 0;
  const publicSource = {
    kind: "agentChat",
    conversationId,
    ownerMemberId: conversation.memberId,
    eventCount: conversation.eventCount,
  } satisfies PublicLinkSource;

  const close = () => {
    setStaged(new Map());
    setSearch("");
    setFailed(false);
    onClose();
  };

  const report = (error: unknown) => {
    captureException(error);
    setFailed(true);
  };

  const stage = (entry: StagedShare) => {
    setStaged(new Map(staged).set(stagedShareKey(entry), entry));
    setSearch("");
  };

  const unstage = (entry: StagedShare) =>
    setStaged(new Map([...staged].filter(([key]) => key !== stagedShareKey(entry))));

  const share = async () => {
    if (pending || staged.size === 0) return;
    setPending(true);
    setFailed(false);
    try {
      await Promise.all(
        [...staged.values()].map((entry) =>
          awaitAgentMutation(
            entry.kind === "member"
              ? zero.mutate(
                  mutators.ai.addMemberShare({
                    conversationId,
                    id: createId(),
                    memberId: entry.memberId,
                  }),
                )
              : zero.mutate(
                  mutators.ai.addCircleShare({
                    conversationId,
                    id: createId(),
                    teamId: entry.teamId,
                  }),
                ),
          ),
        ),
      );
      close();
    } catch (error) {
      report(error);
    } finally {
      setPending(false);
    }
  };

  const unshare = (id: string, kind: "people" | "circles") => {
    setFailed(false);
    void awaitAgentMutation(
      kind === "people"
        ? zero.mutate(mutators.ai.removeMemberShare({ conversationId, memberId: id }))
        : zero.mutate(mutators.ai.removeCircleShare({ conversationId, teamId: id })),
    ).catch(report);
  };

  const leave = () =>
    void awaitAgentMutation(
      zero.mutate(mutators.ai.leaveSharedConversation({ conversationId })),
    ).then(onLeft, report);

  const openPublicLink = () => {
    afterDismiss.current = () => publicLinkSheet.open(publicSource, "chat_share");
    close();
  };

  return (
    <NativeSheet
      visible={visible}
      title={m.common_actions_share_conversation()}
      onClose={close}
      onDismiss={() => {
        afterDismiss.current?.();
        afterDismiss.current = null;
      }}
      cancel={{ label: m.common_actions_close(), onPress: close }}
      confirm={
        canEdit
          ? {
              label: m.common_actions_share(),
              onPress: () => void share(),
              disabled: pending || staged.size === 0,
              testID: "agentShareConfirm",
            }
          : undefined
      }
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerClassName="pb-10"
      >
        <Text className="mx-4 mt-1 text-[15px] text-muted-foreground leading-5">
          {canEdit ? m.agents_share_description_owner() : m.agents_share_description_participant()}
        </Text>
        {canEdit ? (
          <View className="mx-4 mt-4">
            <TextField
              testID="shareSearchInput"
              value={search}
              onChangeText={setSearch}
              placeholder={m.agents_share_search_placeholder()}
              accessibilityLabel={m.agents_share_add_people()}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              containerClassName="rounded-full"
              leading={<Icon icon={Search} size={16} tone="secondary" />}
            />
          </View>
        ) : null}
        <StagedShares entries={[...staged.values()]} onRemove={unstage} />
        {failed ? (
          <Text className="mx-4 mt-3 text-destructive text-footnote">
            {m.agents_share_update_failed()}
          </Text>
        ) : null}
        {searching ? (
          <AgentShareResults
            key={retry}
            search={search}
            conversation={conversation}
            myMemberId={myMemberId}
            staged={staged}
            onSelect={stage}
            onRetry={() => setRetry((count) => count + 1)}
          />
        ) : (
          <>
            <ShareAccessGroup
              conversation={conversation}
              myMemberId={myMemberId}
              canEdit={canEdit}
              onUnshare={unshare}
            />
            <PublicLinkShareGroup source={publicSource} onOpen={openPublicLink} />
          </>
        )}
        {canEdit ? null : (
          <InsetGroup className="mt-6">
            <ListRow
              title={m.agents_share_leave()}
              tone="destructive"
              onPress={() =>
                confirmDestructive({
                  title: m.agents_share_leave_confirm_title(),
                  message: m.agents_share_leave_confirm_description(),
                  confirmLabel: m.agents_share_leave(),
                  cancelLabel: m.common_actions_cancel(),
                  onConfirm: leave,
                })
              }
            />
          </InsetGroup>
        )}
      </ScrollView>
    </NativeSheet>
  );
};
