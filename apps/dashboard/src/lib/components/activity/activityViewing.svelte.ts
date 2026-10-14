import { useRealtimeActivity } from "$lib/realtimeActivity";
import { useAppStartup } from "$lib/stores/appStartup.svelte";

export type ActivityViewingTarget =
  | { readonly kind: "dm"; readonly partnerId: string }
  | { readonly kind: "circleChat"; readonly teamId: string };

export const useActivityViewing = (target: () => ActivityViewingTarget) => {
  const realtimeActivity = useRealtimeActivity();
  const startup = useAppStartup();

  $effect(() => {
    const current = target();

    if (startup?.pending) return;

    return current.kind === "dm"
      ? realtimeActivity.registerViewingDm(current.partnerId)
      : realtimeActivity.registerViewingCircle({ teamId: current.teamId, view: "chat" });
  });
};
