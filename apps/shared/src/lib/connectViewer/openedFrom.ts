import { withoutConnectViewOpenedFrom } from "@reintersect/effect/schema/connectView";
import { Option } from "effect";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";

export const forgetViewerOpenedFrom = () => {
  const untracked = withoutConnectViewOpenedFrom(page.url);

  if (Option.isSome(untracked)) replaceState(untracked.value, page.state);
};
