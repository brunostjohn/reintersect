import type { ToolSearchTarget } from "@/lib/agents/types";
import type { ToolSearchConnections } from "./useToolSearchConnections";
import { m } from "@reintersect/copy/messages";
import { internalToolkitSlug } from "@reintersect/effect/schema/integrations";
import { cn, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { CircleCheck } from "lucide-react-native";
import { View } from "react-native";
import { AgentPill } from "@/components/agents/AgentPill";
import { Icon } from "@/components/native/Icon";
import { useMe } from "@/hooks/useMe";
import { haptics } from "@/lib/haptics";
import { ToolkitMark, useToolkitLabel } from "./SearchConnectorFindings";
import { useMcpConnectSession } from "./useMcpConnectSession";

const ROW_MARK_SIZE = 16;

interface TargetRowProps {
  target: ToolSearchTarget;
  connections: ToolSearchConnections;
  first: boolean;
}

interface TargetLineOptions {
  readonly target: ToolSearchTarget;
  readonly name: string;
  readonly done: boolean;
  readonly canAct: boolean;
}

const targetLine = ({ target, name, done, canAct }: TargetLineOptions) => {
  if (done) return name;
  if (target.kind === "suggestion") return m.agents_activity_tool_search_not_connected({ name });

  return canAct
    ? m.common_feedback_provider_needs_reconnecting({ provider: name })
    : m.agents_activity_tool_search_admin_reconnect({ name });
};

const TargetRow = ({ target, connections, first }: TargetRowProps) => {
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const session = useMcpConnectSession();
  const connector = connections.targetConnectorOf(target);
  const label = useToolkitLabel(target.toolkit, connector);
  const name = target.name ?? label;
  const suggestion = target.kind === "suggestion";
  const workspace = target.authType === "workspace";
  const done = suggestion && connections.connected(target);
  const canAct = connector !== undefined || !workspace || isAdminOrOwner;

  const act = () => {
    if (connector !== undefined) {
      session.open({ connectorId: connector.id }, name);
      return;
    }
    haptics.tap();
    router.push({
      pathname: workspace ? "/settings/agents/workspace/connectors" : "/settings/agents/connectors",
      params: { toolkitSlug: internalToolkitSlug(target.toolkit) },
    });
  };

  return (
    <View
      testID={`searchConnectorTarget-${target.kind}-${target.toolkit}`}
      className={cn(
        "min-h-11 flex-row items-center gap-2.5 px-3 py-1.5",
        !first && "border-border border-t",
      )}
    >
      <ToolkitMark toolkit={target.toolkit} connector={connector} size={ROW_MARK_SIZE} />
      <Text numberOfLines={2} className="min-w-0 flex-1 text-foreground/90 text-footnote">
        {targetLine({ target, name, done, canAct })}
      </Text>
      {done ? (
        <View className="flex-row items-center gap-1.5">
          <Icon icon={CircleCheck} size={13} tone="secondary" />
          <Text className="text-footnote text-muted-foreground">{m.common_status_connected()}</Text>
        </View>
      ) : null}
      {!done && canAct ? (
        <AgentPill
          testID={`searchConnectorTargetAction-${target.toolkit}`}
          tone="outline"
          disabled={session.opening}
          label={suggestion ? m.common_actions_connect() : m.common_actions_reconnect()}
          onPress={act}
        />
      ) : null}
    </View>
  );
};

export interface SearchConnectorTargetsProps {
  targets: readonly ToolSearchTarget[];
  connections: ToolSearchConnections;
}

export const SearchConnectorTargets = ({ targets, connections }: SearchConnectorTargetsProps) => (
  <View
    testID="searchConnectorTargets"
    className="overflow-hidden rounded-xl border border-border bg-muted/30"
  >
    {targets.map((target, position) => (
      <TargetRow
        key={`${target.kind}:${target.toolkit}`}
        target={target}
        connections={connections}
        first={position === 0}
      />
    ))}
  </View>
);
