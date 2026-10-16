// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { MountWhileOpen } from "./mountWhileOpen.svelte.ts";

class TestRow {
  current = $state(true);
  readonly engage = () => undefined;
}

describe("MountWhileOpen", () => {
  it("mounts while open and through the close until its animation settles", () => {
    const popup = new MountWhileOpen();

    expect(popup.mounted).toBe(false);

    popup.open = true;
    expect(popup.mounted).toBe(true);

    popup.open = false;
    expect(popup.mounted).toBe(true);

    popup.settled(false);
    expect(popup.mounted).toBe(false);
  });

  it("ignores an open animation finishing", () => {
    const popup = new MountWhileOpen();

    popup.open = true;
    popup.settled(true);

    expect(popup.open).toBe(true);
    expect(popup.mounted).toBe(true);
  });

  it("closes and unmounts when its row's liveness changes", () => {
    const row = new TestRow();
    const popup = new MountWhileOpen(row);

    popup.open = true;
    row.current = false;

    expect(popup.open).toBe(false);
    expect(popup.mounted).toBe(false);

    row.current = true;

    expect(popup.open).toBe(false);
  });
});
