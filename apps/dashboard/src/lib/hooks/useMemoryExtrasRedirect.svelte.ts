import { goto } from "$app/navigation";
import { page } from "$app/state";
import { useMemoryExtrasFeature } from "./useMemoryExtrasFeature.svelte";

export const useMemoryExtrasRedirect = (href: () => string | undefined) => {
  const extras = useMemoryExtrasFeature();

  $effect(() => {
    const target = href();

    if (target === undefined || extras.current || !extras.resolved) return;

    void goto(target, { replaceState: true, state: { ...page.state } });
  });

  return extras;
};
