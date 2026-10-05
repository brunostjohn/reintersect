import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AppStreamChipMenuPlayground from "./AppStreamChipMenuPlayground.svelte";
import { storyStream } from "./appStreamsStoryFixtures";

const stream = storyStream({ id: "stream-github", name: "GitHub" });

afterEach(cleanup);

describe("app stream settings permission", () => {
  it.each(["owner", "admin", "member"] as const)(
    "shows settings only to managers: %s",
    async (role) => {
      render(AppStreamChipMenuPlayground, { stream, role });

      expect(await screen.findByRole("menuitemcheckbox")).toBeTruthy();
      expect(Boolean(screen.queryByRole("menuitem", { name: m.common_labels_settings() }))).toBe(
        role !== "member",
      );
    },
  );

  it.each(["loading", "error", "empty"] as const)(
    "hides settings when permissions are %s",
    async (state) => {
      render(AppStreamChipMenuPlayground, { stream, state });

      expect(await screen.findByRole("menuitemcheckbox")).toBeTruthy();
      expect(screen.queryByRole("menuitem", { name: m.common_labels_settings() })).toBeNull();
    },
  );
});
