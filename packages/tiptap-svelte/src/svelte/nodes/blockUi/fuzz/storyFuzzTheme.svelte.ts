import type { FuzzStoryTheme } from "./storyFuzz.ts";

export const useFuzzStoryTheme = (theme: () => FuzzStoryTheme) => {
  $effect(() => {
    const dark = theme() === "dark";
    const targets = [document.documentElement, document.body];
    const previous = targets.map((target) => target.classList.contains("dark"));
    const enforce = () => {
      for (const target of targets) {
        if (target.classList.contains("dark") !== dark) target.classList.toggle("dark", dark);
      }
    };
    const observer = new MutationObserver(enforce);

    enforce();

    for (const target of targets) observer.observe(target, { attributeFilter: ["class"] });

    return () => {
      observer.disconnect();

      for (const [index, target] of targets.entries()) {
        target.classList.toggle("dark", previous[index]);
      }
    };
  });
};
