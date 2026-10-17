import type { BlockUiAttribution } from "@reintersect/tiptap/isomorphic/blockUiView";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useFeatureFlagResult } from "posthog-react-native";
import { useMemo } from "react";
import { wrapApollo } from "@/lib/apolloCdn";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

const USABLE_INSTALL_STATUSES: ReadonlyArray<string> = ["Active", "AwaitingReconsent"];

interface InstallRow {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly app?: {
    readonly id: string;
    readonly name: string;
    readonly iconAssetId?: string | null;
    readonly iconTransformedAt?: number | null;
    readonly archivedAt?: number | null;
  } | null;
}

export interface InstalledApp {
  readonly appId: string;
  readonly installId: string;
  readonly name: string;
  readonly iconUrl: string | undefined;
  readonly iconTransformedAt: number | null;
  readonly dev: boolean;
}

const installedApp = (row: InstallRow) =>
  pipe(
    Option.fromNullable(row.app),
    Option.filter(
      (app) => app.archivedAt == null && Array.contains(USABLE_INSTALL_STATUSES, row.status),
    ),
    Option.map(
      (app): InstalledApp => ({
        appId: app.id,
        installId: row.id,
        name: app.name,
        iconUrl: wrapApollo(app.iconAssetId),
        iconTransformedAt: app.iconTransformedAt ?? null,
        dev: row.kind === "DevMember",
      }),
    ),
  );

const attributionOf = ({ name, iconUrl, iconTransformedAt }: InstalledApp): BlockUiAttribution => ({
  name,
  iconUrl,
  iconTransformedAt,
});

export const useInstalledApps = () => {
  const flag = useFeatureFlagResult("integrations", posthog);
  const enabled = dev || (flag?.variant ?? flag?.enabled) === true;
  const [workspace] = useQuery(enabled && queries.appInstalls.workspace({}));
  const [mine] = useQuery(enabled && queries.appInstalls.mine({}));

  return useMemo(() => {
    const apps = Array.filterMap([...(mine ?? []), ...(workspace ?? [])], installedApp);

    return {
      apps,
      attributionOf: (appId: string | undefined) =>
        pipe(
          Array.findFirst(apps, (app) => app.appId === appId),
          Option.map(attributionOf),
          Option.getOrUndefined,
        ),
      byInstallId: (installId: string) =>
        Option.getOrUndefined(Array.findFirst(apps, (app) => app.installId === installId)),
    };
  }, [mine, workspace]);
};
