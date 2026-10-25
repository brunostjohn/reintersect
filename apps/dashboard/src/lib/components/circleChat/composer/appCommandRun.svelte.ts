import type { AppCommandRerun } from "$lib/components/circleChat/apps/invocations/commandRerun";
import type { AppCommandSurface } from "$lib/components/circleChat/apps/invocations/types";
import type { AppCommandForm } from "./appCommandForm.svelte";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZeroMutation } from "$lib/components/zero";

interface AppCommandRunRequest {
  readonly form: AppCommandForm;
  readonly surface: AppCommandSurface;
}

export interface RejectedAppCommand extends AppCommandRerun {
  readonly surface: AppCommandSurface;
}

export const useAppCommandRun = (
  onRejected: (rejected: RejectedAppCommand, error: unknown) => void,
) => {
  const run = useZeroMutation(() => ({
    mutator: mutators.appInvocation.runCommand,
    notifyError: false,
    onError: ({ error }, { installId, command, options, surface }) =>
      onRejected({ installId, command, options, surface }, error),
  }));

  return ({ form, surface }: AppCommandRunRequest) =>
    void run.mutate({
      id: createId(),
      installId: form.pick.app.installId,
      command: form.pick.command.name,
      options: form.values,
      surface,
    });
};
