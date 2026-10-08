import { useState } from "react";
import { WorkspaceIntegrationsDirectory } from "@/components/settings/integrations/WorkspaceIntegrationsDirectory";

export default function WorkspaceIntegrationsScreen() {
  const [retry, setRetry] = useState(0);

  return (
    <WorkspaceIntegrationsDirectory
      key={retry}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
}
