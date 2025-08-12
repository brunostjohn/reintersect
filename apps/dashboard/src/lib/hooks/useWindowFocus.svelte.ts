import { onMount } from "svelte";

export const useWindowFocus = () => {
  let value = $state<boolean>(true);

  const checkFocus = () => {
    value = document.visibilityState === "visible";
  };

  onMount(() => {
    document.addEventListener("visibilitychange", checkFocus);
    checkFocus();
  });

  return {
    get value() {
      return value;
    },
  };
};
