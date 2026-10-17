import type { CircleStatusIcon } from "@reintersect/effect/schema";
import type { StatusIconPickRequest } from "@/components/circles/settings/StatusIconPickerSheet";
import type { CircleStatusSource } from "@/components/circles/settings/statusSet";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { CircleStatusGlyph } from "@/components/circles/settings/CircleStatusGlyph";
import { StatusIconButton } from "@/components/circles/settings/StatusIconPickerSheet";
import { statusIconChoice } from "@/components/circles/settings/statusIconLabels";
import { proposalEvidenceCount, proposalExamples } from "@/components/circles/settings/statusSet";
import { SettingsButton } from "@/components/settings/SettingsButton";

interface ProposalExampleLinkProps {
  teamId: string;
  postId: string;
}

const ProposalExampleLink = ({ teamId, postId }: ProposalExampleLinkProps) => {
  const router = useRouter();
  const [conversation] = useQuery(queries.circleChat.conversation({ teamId, postId }));
  const title = conversation?.id === postId ? conversation.titleText.trim() : "";

  if (title.length === 0) return null;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: "/conversation/[id]", params: { id: postId } })}
      className="active:opacity-60"
    >
      <Text className="text-[13px] text-muted-foreground underline decoration-border">{title}</Text>
    </Pressable>
  );
};

export interface StatusProposalCardProps {
  proposal: CircleStatusSource;
  teamId: string;
  canReview: boolean;
  onPickIcon: (request: StatusIconPickRequest) => void;
  onAccept: (icon: CircleStatusIcon | null) => void;
  onDismiss: () => void;
}

export const StatusProposalCard = ({
  proposal,
  teamId,
  canReview,
  onPickIcon,
  onAccept,
  onDismiss,
}: StatusProposalCardProps) => {
  const [picked, setPicked] = useState<CircleStatusIcon | null | undefined>(undefined);
  const icon = picked === undefined ? statusIconChoice(proposal.icon) : picked;
  const examples = proposalExamples(proposal);
  const evidenceCount = proposalEvidenceCount(proposal);

  return (
    <View
      accessibilityLabel={m.circle_chat_settings_proposal_region({ label: proposal.label })}
      className="rounded-xl border border-border border-dashed bg-background p-4"
      testID={`statusProposal-${proposal.id}`}
    >
      <View className="flex-row items-center gap-3">
        {canReview ? (
          <StatusIconButton
            phase={proposal.phase}
            icon={icon}
            label={proposal.label}
            onPress={() => onPickIcon({ phase: proposal.phase, icon, onSelect: setPicked })}
          />
        ) : (
          <View
            className="size-7 shrink-0 items-center justify-center"
            importantForAccessibility="no"
          >
            <CircleStatusGlyph phase={proposal.phase} icon={icon} />
          </View>
        )}
        <View className="min-w-0 flex-1">
          <Text className="font-medium text-sm" numberOfLines={1}>
            {proposal.label}
          </Text>
          <Text className="mt-0.5 text-[13px] text-muted-foreground">
            {evidenceCount > 0
              ? `${phaseLabel(proposal.phase)} · ${m.circle_chat_settings_proposal_why({ count: evidenceCount })}`
              : phaseLabel(proposal.phase)}
          </Text>
        </View>
      </View>

      {evidenceCount > 0 ? (
        <View
          accessibilityLabel={m.circle_chat_settings_proposal_examples()}
          className="mt-4 items-start gap-1 pl-10"
        >
          {examples.map((postId) => (
            <ProposalExampleLink key={postId} teamId={teamId} postId={postId} />
          ))}
        </View>
      ) : null}

      <View className="mt-4 flex-row items-center gap-2 pl-10">
        {canReview ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={onDismiss}
              className="-ms-3 h-8 justify-center rounded-md px-3 active:bg-muted"
            >
              <Text className="text-[13px] text-foreground">
                {m.circle_chat_settings_proposal_dismiss()}
              </Text>
            </Pressable>
            <SettingsButton
              label={m.circle_chat_settings_proposal_accept()}
              variant="secondary"
              size="sm"
              onPress={() => onAccept(icon)}
            />
          </>
        ) : (
          <Text className="text-[13px] text-muted-foreground">
            {m.circle_chat_settings_proposal_admin_only()}
          </Text>
        )}
      </View>
    </View>
  );
};
