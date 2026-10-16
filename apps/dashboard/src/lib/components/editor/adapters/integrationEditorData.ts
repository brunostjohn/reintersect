import { provideIntegrationAppData } from "./integrationAppData";
import {
  provideIntegrationInstalledApps,
  zeroIntegrationInstalledApps,
} from "./integrationApps.svelte";
import { provideIntegrationBlockActions } from "./integrationBlockActions";
import { provideZeroIntegrationBlockData } from "./integrationBlockData.svelte";
import {
  IntegrationBlockPreviews,
  provideIntegrationBlockPreviews,
} from "./integrationBlockPreviews.svelte";
import { provideIntegrationMessageActions } from "./integrationMessageActionRun";
import { provideIntegrationReferencePaste } from "./integrationReferencePaste";
import { provideIntegrationSlash } from "./integrationSlash.svelte";

export const provideZeroIntegrationEditorData = () => {
  const apps = zeroIntegrationInstalledApps();
  const previews = new IntegrationBlockPreviews();

  provideIntegrationInstalledApps(apps);
  provideIntegrationBlockPreviews(previews);
  provideZeroIntegrationBlockData(previews);
  provideIntegrationBlockActions();
  provideIntegrationAppData(apps);
  provideIntegrationSlash({ apps, previews });
  provideIntegrationReferencePaste(apps);
  provideIntegrationMessageActions();
};
