import type { AppCommandSurface } from "$lib/components/circleChat/apps/invocations/types";
import type { AppCommandForm } from "./appCommandForm.svelte";
import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { commandLabel } from "$lib/components/circleChat/apps/invocations/appInvocationText";
import { AppInvocationsRPCClient, eq } from "$lib/effect";
import { commandRejection } from "./appCommandForm.svelte";

interface AppCommandRunRequest {
  readonly form: AppCommandForm;
  readonly surface: AppCommandSurface;
}

const runAppCommand = Effect.fnUntraced(function* ({ form, surface }: AppCommandRunRequest) {
  const client = yield* AppInvocationsRPCClient;

  return yield* client.RunAppCommand({
    installId: form.pick.app.installId,
    command: form.pick.command.name,
    options: form.values,
    surface,
  });
});

export const useAppCommandRun = (onRan: (form: AppCommandForm) => void) => {
  const run = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["app-command", "run"],
      mutationFn: runAppCommand,
      onSuccess: (_invocation, { form }) => onRan(form),
      onError: (error, { form }) =>
        form.reject(
          commandRejection({
            error,
            app: form.pick.app.name,
            command: commandLabel(form.pick.command.name),
          }),
        ),
    }),
  );

  return {
    get pending() {
      return run.isPending;
    },
    run: (request: AppCommandRunRequest) => run.mutate(request),
  };
};
