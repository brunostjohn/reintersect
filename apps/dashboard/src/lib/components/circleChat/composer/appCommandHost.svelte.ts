import type { IntegrationCommandPick, IntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import type { AppCommandRerun } from "$lib/components/circleChat/apps/invocations/commandRerun";
import { setIntegrationCommandHost } from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
import { useZeroQuery } from "$lib/components/zero";

interface ProvideAppCommandHostOptions {
  readonly target: () => IntegrationInsertTarget | undefined;
  readonly choose: (pick: IntegrationCommandPick) => void;
}

export const provideAppCommandHost = ({ target, choose }: ProvideAppCommandHostOptions) => {
  const installed = useIntegrationInstalledApps();
  const circle = useZeroQuery(() => {
    const current = target();

    return current?.kind === "circle"
      ? queries.circles.byId({ circleId: current.circleId })
      : undefined;
  });

  const reachable = $derived.by(() => {
    const current = target();

    if (current === undefined) return false;

    return current.kind === "message" || circle.current?.external === false;
  });
  const apps = $derived(reachable ? (installed?.commandApps ?? []) : []);

  setIntegrationCommandHost({
    get apps() {
      return apps;
    },
    choose,
  });

  return {
    pickFor: ({ installId, command }: AppCommandRerun) =>
      Option.getOrUndefined(
        Option.flatMap(
          Array.findFirst(apps, (app) => app.installId === installId),
          (app) =>
            Option.map(
              Array.findFirst(app.commands, ({ name }) => name === command),
              (found): IntegrationCommandPick => ({ app, command: found }),
            ),
        ),
      ),
  };
};
