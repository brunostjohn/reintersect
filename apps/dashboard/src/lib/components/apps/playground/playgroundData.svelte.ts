import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
import type { PlaygroundCurrentVersion } from "./playgroundVersions";
import { queries } from "@reintersect/zero";
import { useQueryClient } from "@tanstack/svelte-query";
import { Option } from "effect";
import { watch } from "runed";
import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";
import { integrationManifestOf } from "$lib/components/editor/adapters/integrationManifest";
import { useZeroQuery } from "$lib/components/zero";
import { playgroundInstallKeys } from "./playgroundQueries";

export type PlaygroundStatus =
  | "checking"
  | "unavailable"
  | "ready"
  | "unreadable"
  | "failed"
  | "loading"
  | "noInstall";

export interface PlaygroundApp {
  readonly id: string;
  readonly name: string;
  readonly iconAssetId?: string | null;
  readonly iconTransformedAt?: number | null;
}

export interface PlaygroundView {
  readonly app: PlaygroundApp;
  readonly installId: string;
  readonly version: PlaygroundCurrentVersion;
  readonly manifest: IntegrationManifest;
}

export interface PlaygroundDataOptions {
  readonly appId: () => string;
}

export class PlaygroundData {
  readonly #flag = useIntegrationsFlag();
  readonly #queryClient = useQueryClient();
  readonly #installs;
  readonly #install;
  readonly #manifest;
  readonly #view;
  readonly #status;

  constructor({ appId }: PlaygroundDataOptions) {
    this.#installs = useZeroQuery(() =>
      this.#flag.enabled ? queries.appInstalls.mine({}) : undefined,
    );
    this.#install = $derived(
      this.#installs.current?.find((row) => row.appId === appId() && row.app),
    );
    this.#manifest = $derived(integrationManifestOf(this.#install?.version?.manifest));
    this.#view = $derived.by((): PlaygroundView | undefined => {
      const install = this.#install;
      const app = install?.app;
      const version = install?.version;

      if (install === undefined || app === undefined || version === undefined) return;

      return Option.match(this.#manifest, {
        onNone: () => undefined,
        onSome: (manifest) => ({
          app,
          installId: install.id,
          version: { id: install.versionId, number: version.number },
          manifest,
        }),
      });
    });
    this.#status = $derived.by((): PlaygroundStatus => {
      if (this.#flag.state === "loading") return "checking";
      if (this.#flag.state === "disabled") return "unavailable";
      if (this.#view !== undefined) return "ready";
      if (this.#install?.app && this.#install.version) return "unreadable";
      if (this.#installs.error) return "failed";
      if (this.#installs.incomplete) return "loading";

      return "noInstall";
    });

    watch(
      () => ({ installId: this.#install?.id, versionId: this.#install?.versionId }),
      ({ installId, versionId }, previous) => {
        if (installId === undefined || previous === undefined) return;
        if (previous.installId !== installId || previous.versionId === versionId) return;

        for (const queryKey of playgroundInstallKeys(installId)) {
          void this.#queryClient.invalidateQueries({ queryKey });
        }
      },
    );
  }

  get status() {
    return this.#status;
  }

  get view() {
    return this.#view;
  }

  get app() {
    return this.#install?.app;
  }
}
