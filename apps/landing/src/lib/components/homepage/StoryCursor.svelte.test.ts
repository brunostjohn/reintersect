import { cleanup, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StoryCursor from "./StoryCursor.svelte";

afterEach(cleanup);

describe("chapter cursor click position", () => {
  it.each([false, true])(
    "keeps the pre-click target when a panel inserts (compact: %s)",
    async (compact) => {
      const stage = document.createElement("div");
      const button = document.createElement("button");
      const geometry = { top: 200 };
      button.dataset.demo = "resolve";
      button.style.opacity = "1";
      stage.append(button);
      vi.spyOn(stage, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 0, 1000, 600),
      );
      vi.spyOn(button, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(100, geometry.top, 30, 30),
      );
      const props = {
        stage,
        compact,
        active: true,
        reducedMotion: false,
        geometryRevision: 0,
        cursor: { from: "resolve", target: "resolve", travel: 0.999, press: 0, opacity: 1 },
      };
      const view = render(StoryCursor, { props });
      const svg = view.container.querySelector("svg");
      await waitFor(() => expect(svg?.style.opacity).toBe("1"));

      geometry.top = 364;
      await view.rerender({ ...props, cursor: { ...props.cursor, travel: 1, press: 0.5 } });
      const targetTranslation = compact
        ? "translate3d(102px, 202px, 0)"
        : "translate3d(113px, 213.5px, 0)";
      await waitFor(() => expect(svg?.style.transform).toBe(`${targetTranslation} scale(0.94)`));

      button.remove();
      await view.rerender({ ...props, cursor: { ...props.cursor, travel: 1, press: 1 } });
      expect(svg?.style.transform).toBe(`${targetTranslation} scale(0.88)`);
    },
  );

  it("does no measurement while the cursor idles invisibly before its first cue", async () => {
    const stage = document.createElement("div");
    const button = document.createElement("button");
    button.dataset.demo = "resolve";
    stage.append(button);
    const bounds = vi.spyOn(stage, "getBoundingClientRect");
    const query = vi.spyOn(stage, "querySelectorAll");

    const view = render(StoryCursor, {
      props: {
        stage,
        compact: false,
        active: true,
        reducedMotion: false,
        geometryRevision: 0,
        cursor: { from: "resolve", target: "resolve", travel: 0, press: 0, opacity: 0 },
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(view.container.querySelector("svg")?.style.opacity).toBe("0");
    expect(bounds).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});
