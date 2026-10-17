import type { ReactNode } from "react";
import type { ReferralCopyTarget } from "@/components/settings/referrals/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useMutation } from "@tanstack/react-query";
import { Duration, Effect } from "effect";
import * as Clipboard from "expo-clipboard";
import { CircleAlert, RotateCcw } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { GroupedMessage, GroupedSeparator } from "@/components/settings/GroupedRows";
import { referralView } from "@/components/settings/referrals/referralView";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { SettingsDetailRow } from "@/components/settings/SettingsControls";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { captureMobileEvent } from "@/lib/analytics";
import { DASHBOARD_URL } from "@/lib/constants";
import { eq } from "@/lib/effect/client";
import { WorkspaceRPCClient } from "@/lib/effect/rpc";
import { showToast } from "@/lib/toast";

const ZERO_SYNC_GRACE = Duration.seconds(3);
const COPY_FAILED = {
  link: m.common_feedback_couldnt_copy_link,
  code: m.settings_workspace_referrals_code_copy_failed,
} satisfies Record<ReferralCopyTarget, () => string>;

const copy = (copied: ReferralCopyTarget, text: string) =>
  Clipboard.setStringAsync(text).then(
    () => {
      captureMobileEvent("referral_link_copied", { copied });
      return true;
    },
    () => {
      showToast({ kind: "error", title: COPY_FAILED[copied]() });
      return false;
    },
  );

interface ReferralRowProps {
  label: string;
  detail: ReactNode;
  trailing: ReactNode;
  separator?: boolean;
}

const ReferralRow = ({ label, detail, trailing, separator = false }: ReferralRowProps) => (
  <View className="min-h-14 flex-row items-center gap-4 px-4 py-3.5">
    <View className="min-w-0 flex-1">
      <Text className="font-medium text-sm">{label}</Text>
      {detail}
    </View>
    {trailing}
    {separator ? <GroupedSeparator /> : null}
  </View>
);

interface CopyButtonProps {
  target: ReferralCopyTarget;
  text: string;
  label: string;
  disabled: boolean;
}

const CopyButton = ({ target, text, label, disabled }: CopyButtonProps) => {
  const feedback = useCopyFeedback(text);

  return (
    <SettingsButton
      testID={`referralCopy-${target}`}
      label={m.common_actions_copy()}
      accessibilityLabel={label}
      leading={<CopyFeedbackIcon copied={feedback.copied} />}
      size="sm"
      disabled={disabled}
      className="opacity-100"
      onPress={() => feedback.copy(() => copy(target, text))}
    />
  );
};

const ReferralsSkeleton = () => (
  <View accessibilityRole="progressbar" accessibilityState={{ busy: true }}>
    <InsetGroup className="mt-6">
      {[0, 1].map((row) => (
        <View key={row} className="min-h-14 flex-row items-center gap-4 px-4 py-3.5">
          <View className="min-w-0 flex-1 gap-2 py-0.5">
            <Skeleton className="h-4 w-14 rounded-md" />
            <Skeleton className="h-3.5 w-56 max-w-full rounded-md" />
          </View>
          <Skeleton className="h-8 w-[72px] rounded-md" />
          {row === 0 ? <GroupedSeparator /> : null}
        </View>
      ))}
    </InsetGroup>
    <View className="mx-4 mt-3 h-5 justify-center px-1">
      <Skeleton className="h-3.5 w-20 rounded-md" />
    </View>
  </View>
);

export default function ReferralsSettingsScreen() {
  const [row, details] = useQuery(queries.orgs.workspaceReferralCode());
  const ensure = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceRPCClient;

        yield* client.WorkspaceEnsureReferralCode();
        yield* Effect.sleep(ZERO_SYNC_GRACE);
      }),
    }),
  );
  const view = referralView({
    row,
    failed: details.type === "error",
    complete: details.type === "complete",
    ensure: ensure.status,
    origin: DASHBOARD_URL,
    now: Date.now(),
  });
  const open = view.status === "ready" && view.availability === "open";
  const missing = details.type === "complete" && row === undefined;
  const { isIdle, mutate } = ensure;

  useEffect(() => {
    if (missing && isIdle) mutate(undefined);
  }, [missing, isIdle, mutate]);

  const retry = () => {
    if (details.type === "error") details.retry();
    if (ensure.isError) ensure.mutate(undefined);
  };

  return (
    <SettingsScaffold
      testID="settingsReferralsScreen"
      title={m.settings_workspace_referrals_title()}
    >
      {view.status === "loading" ? <ReferralsSkeleton /> : null}
      {view.status === "failed" ? (
        <InsetGroup className="mt-6">
          <View accessibilityRole="alert" className="flex-row items-center gap-3 px-4 py-4">
            <Icon icon={CircleAlert} size={16} tone="destructive" />
            <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-[18px]">
              {m.settings_workspace_referrals_load_failed()}
            </Text>
            <SettingsButton
              label={m.common_actions_try_again()}
              icon={RotateCcw}
              size="sm"
              onPress={retry}
            />
          </View>
        </InsetGroup>
      ) : null}
      {view.status === "empty" ? (
        <InsetGroup className="mt-6">
          <SettingsDetailRow
            label={m.settings_workspace_referrals_link_label()}
            subtitle={m.settings_workspace_referrals_empty()}
          />
        </InsetGroup>
      ) : null}
      {view.status === "ready" ? (
        <>
          <GroupedMessage>{view.rules}</GroupedMessage>
          <InsetGroup className={cn("mt-4", !open && "opacity-50")}>
            <ReferralRow
              separator
              label={m.settings_workspace_referrals_link_label()}
              detail={
                <Text
                  selectable
                  numberOfLines={1}
                  className="mt-px font-[Menlo] text-[12.5px] text-muted-foreground leading-5"
                >
                  {view.displayUrl}
                </Text>
              }
              trailing={
                <CopyButton
                  target="link"
                  text={view.url}
                  label={m.common_actions_copy_link()}
                  disabled={!open}
                />
              }
            />
            <ReferralRow
              label={m.common_labels_code()}
              detail={
                <Text className="mt-px text-[13px] text-muted-foreground leading-5">
                  {m.settings_workspace_referrals_code_prefix()}{" "}
                  <Text
                    selectable
                    className="font-[Menlo] font-medium text-[12.5px] text-foreground"
                  >
                    {view.code}
                  </Text>{" "}
                  {m.settings_workspace_referrals_code_suffix()}
                </Text>
              }
              trailing={
                <CopyButton
                  target="code"
                  text={view.code}
                  label={m.settings_workspace_referrals_copy_code()}
                  disabled={!open}
                />
              }
            />
          </InsetGroup>
          {view.note === null ? null : (
            <Text
              className={cn(
                "mx-4 mt-3 px-1 text-[13px] tabular-nums",
                open ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {view.note}
            </Text>
          )}
        </>
      ) : null}
    </SettingsScaffold>
  );
}
