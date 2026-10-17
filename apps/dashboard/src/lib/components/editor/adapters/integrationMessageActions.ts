import type { InstalledIntegrationApp } from "./types";
import { Array, Option } from "effect";

export interface IntegrationMessageActionItem {
  readonly key: string;
  readonly appId: string;
  readonly installId: string;
  readonly appName: string;
  readonly dev: boolean;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
  readonly actionId: string;
  readonly label: string;
  readonly icon?: string;
}

export const integrationMessageActionsOf = (apps: ReadonlyArray<InstalledIntegrationApp>) =>
  Array.flatMap(apps, (app) =>
    Array.flatMap(Option.toArray(app.manifest), ({ messageActions }) =>
      Array.map(
        messageActions,
        (action): IntegrationMessageActionItem => ({
          key: `${app.installId}:${action.id}`,
          appId: app.appId,
          installId: app.installId,
          appName: app.name,
          dev: app.dev,
          iconUrl: app.iconUrl,
          iconSrcset: app.iconSrcset,
          actionId: action.id,
          label: action.label,
          icon: action.icon,
        }),
      ),
    ),
  );
