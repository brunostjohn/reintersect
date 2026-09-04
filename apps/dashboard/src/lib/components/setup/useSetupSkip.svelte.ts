import type { SetupItemId } from "./items";
import { mutators } from "@reintersect/zero";
import { useZeroMutation } from "$lib/components/zero";

class SetupSkipState {
  readonly #mutation = useZeroMutation(() => ({ mutator: mutators.member.skipSetupItem }));

  skip = (ids: readonly SetupItemId[]) => {
    for (const slug of ids) void this.#mutation.mutate({ slug });
  };
}

export const useSetupSkip = () => new SetupSkipState();
