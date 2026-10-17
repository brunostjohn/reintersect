import { AppMark } from "@/components/blocks/core/AppMark";
import { useInstalledApps } from "@/components/blocks/core/useInstalledApps";

export interface AgentAppObjectMarkProps {
  readonly appId: string;
  readonly appName: string;
}

export const AgentAppObjectMark = ({ appId, appName }: AgentAppObjectMarkProps) => {
  const { attributionOf } = useInstalledApps();

  return <AppMark src={attributionOf(appId)?.iconUrl} size="label" label={appName} />;
};
