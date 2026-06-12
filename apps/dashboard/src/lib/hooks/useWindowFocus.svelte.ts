import { onMount } from "svelte";
import { on } from "svelte/events";

export const useWindowFocus = () => {
  let value = $state<boolean>(true);

  // A desktop window that loses focus to another app usually stays "visible",
  // so visibility alone can't tell us whether the user is looking at the app.
  const handleVisibilityChange = () => {
    value = document.visibilityState === "visible" && document.hasFocus();
  };

  onMount(() => {
    const offFocus = on(window, "focus", () => {
      value = true;
    });
    // Defer the blur check: focus moving into a same-page iframe (Intercom,
    // FeatureBase, Stripe) blurs the top window but document.hasFocus() stays
    // true — only treat it as unfocused when focus truly left the page.
    const offBlur = on(window, "blur", () => {
      setTimeout(() => {
        value = document.hasFocus();
      }, 0);
    });
    const offVisibilityChange = on(document, "visibilitychange", handleVisibilityChange);
    handleVisibilityChange();

    return () => {
      offFocus();
      offBlur();
      offVisibilityChange();
    };
  });

  return {
    get value() {
      return value;
    },
  };
};
