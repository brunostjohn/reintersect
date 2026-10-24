import type { PoolPhase, PoolRow, PoolRowAction } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { WORKSPACE_MODEL_ACCOUNT_LIMIT } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { Match } from "effect";
import { useEffect, useState } from "react";
import Animated, {
  LayoutAnimationConfig,
  LinearTransition,
  useReducedMotion,
} from "react-native-reanimated";
import { Presence } from "@/components/native/Presence";
import {
  PRESENCE_EASE,
  PRESENCE_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";
import { PoolItem } from "@/components/settings/agents/PoolItem";
import { ProviderConnectFlow } from "@/components/settings/agents/ProviderConnectFlow";
import { poolRows, poolSectionItems, poolStatusLine } from "@/components/settings/agents/poolItems";
import { SharePoolSheet } from "@/components/settings/agents/SharePoolSheet";
import { useAccountSharing } from "@/components/settings/agents/useAccountSharing";
import { useProviderConnect } from "@/components/settings/agents/useProviderConnect";
import {
  SettingsCard,
  SettingsFooter,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";

const CLOCK_TICK_MS = 60_000;

const ITEM_LAYOUT = LinearTransition.duration(PRESENCE_MS).easing(PRESENCE_EASE);

const PoolContent = ({ onRetry }: { onRetry: () => void }) => {
  const z = useZero();
  const reduceMotion = useReducedMotion();
  const { me, isAdminOrOwner } = useMe();
  const connection = useProviderConnect({ owner: "workspace" });
  const sharing = useAccountSharing(true);
  const [accounts, accountsDetails] = useQuery(
    isAdminOrOwner && queries.modelPool.workspaceAccounts(),
  );
  const [status, statusDetails] = useQuery(queries.modelPool.status());
  const [now, setNow] = useState(Date.now);
  const workspaceAccounts = accounts ?? [];
  const rows = poolRows({ workspaceAccounts, shares: sharing.shares, now });
  const loading =
    me === undefined ||
    sharing.loading ||
    (isAdminOrOwner && workspaceAccounts.length === 0 && accountsDetails.type === "unknown") ||
    (!isAdminOrOwner && status === undefined && statusDetails.type === "unknown");
  const phase = Match.value({
    failed: accountsDetails.type === "error" || sharing.failed,
    loading,
  }).pipe(
    Match.when({ failed: true }, (): PoolPhase => "failed"),
    Match.when({ loading: true }, (): PoolPhase => "loading"),
    Match.orElse((): PoolPhase => "ready"),
  );
  const items = poolSectionItems({
    phase,
    rows,
    statusLine: poolStatusLine({
      isAdmin: isAdminOrOwner,
      rowCount: rows.length,
      usable: status?.claudeUsable === true || status?.codexUsable === true,
    }),
    viewerMemberId: me?.id ?? "",
    isAdmin: isAdminOrOwner,
  });
  const atLimit = items.some((item) => item.kind === "add" && item.atLimit);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const remove = (row: PoolRow) =>
    confirmDestructive({
      title: m.settings_agents_pool_remove_confirm_title(),
      message: m.settings_agents_pool_remove_confirm_body(),
      confirmLabel: m.settings_agents_pool_remove(),
      onConfirm: () => {
        if (row.owner.kind === "shared") {
          sharing.stopSharing(row.id);
          return;
        }

        runMutation(z.mutate(mutators.modelPool.removeWorkspaceAccount({ authId: row.id })), {
          title: m.settings_agents_pool_remove_failed(),
        });
      },
    });

  const actOn = (row: PoolRow, action: PoolRowAction) =>
    Match.value(action).pipe(
      Match.when("reconnect", () => void connection.connect(row.account.provider)),
      Match.when("changeReserve", () => {
        if (row.owner.kind === "shared") sharing.openReserve(row.id, row.owner.reservePercent);
      }),
      Match.when("stopSharing", () => sharing.stopSharing(row.id)),
      Match.when("remove", () => remove(row)),
      Match.exhaustive,
    );

  return (
    <>
      <SettingsSectionLabel>{m.settings_agents_pool_title()}</SettingsSectionLabel>
      <SettingsCard>
        <LayoutAnimationConfig skipEntering>
          {items.map((item, index) => (
            <Animated.View
              key={item.key}
              entering={presenceFadeIn(reduceMotion)}
              exiting={presenceFadeOut(reduceMotion)}
              layout={ITEM_LAYOUT}
              className={cn(index > 0 && "border-border border-t")}
            >
              <PoolItem
                item={item}
                now={now}
                addDisabled={connection.busy || connection.flow !== null}
                onRetry={onRetry}
                onAction={actOn}
                onAdd={(provider) => void connection.connect(provider)}
                onShare={() => sharing.openShare(null)}
              />
            </Animated.View>
          ))}
        </LayoutAnimationConfig>
      </SettingsCard>
      <Presence
        value={
          atLimit
            ? m.settings_agents_pool_limit_reached({ count: WORKSPACE_MODEL_ACCOUNT_LIMIT })
            : null
        }
      >
        {(limit) => <SettingsFooter>{limit}</SettingsFooter>}
      </Presence>
      <SettingsFooter>{m.settings_agents_pool_description()}</SettingsFooter>

      <Presence value={connection.flow === null ? null : connection}>
        {(flowing) => <ProviderConnectFlow connection={flowing} />}
      </Presence>

      <Presence value={connection.failure}>
        {(failure) => <Text className="mx-4 mt-3 text-destructive text-sm">{failure}</Text>}
      </Presence>

      <SharePoolSheet sharing={sharing} />
    </>
  );
};

export const WorkspaceModelPool = () => {
  const [attempt, setAttempt] = useState(0);

  return <PoolContent key={attempt} onRetry={() => setAttempt((current) => current + 1)} />;
};
