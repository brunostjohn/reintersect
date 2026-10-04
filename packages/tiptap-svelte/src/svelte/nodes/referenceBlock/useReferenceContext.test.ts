// @vitest-environment jsdom

import type { ReferenceContextData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { referenceContextRow } from "#svelte/nodes/externalReference/referenceContextFixtures.ts";
import ContextHarness from "./ContextHarness.test.svelte";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

interface RenderOptions {
  readonly hosted: boolean;
  readonly hostKey?: string;
  readonly rows?: ReadonlyArray<ReferenceContextData>;
  readonly externalRef: string | undefined;
}

const render = (props: RenderOptions) => {
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(ContextHarness, { target, props });
  mounted.push(component);
  flushSync();

  return { target, component, row: () => target.querySelector("output")?.dataset.row };
};

const ready = referenceContextRow("ready");

describe("useReferenceContext", () => {
  it("reads nothing without a reference host", () => {
    const { row } = render({ hosted: false, rows: [ready], externalRef: ready.externalRef });

    expect(row()).toBe("");
  });

  it("reads the row for this host and reference", () => {
    const { row } = render({ hosted: true, rows: [ready], externalRef: ready.externalRef });

    expect(row()).toBe(ready.externalRef);
  });

  it("ignores rows that belong to another host", () => {
    const { row } = render({
      hosted: true,
      hostKey: "comment_1",
      rows: [ready],
      externalRef: ready.externalRef,
    });

    expect(row()).toBe("");
  });

  it("reads nothing while the reference is unknown", () => {
    const { row } = render({ hosted: true, rows: [ready], externalRef: undefined });

    expect(row()).toBe("");
  });

  it("follows the host when rows arrive", () => {
    const { row, component } = render({ hosted: true, rows: [], externalRef: ready.externalRef });

    expect(row()).toBe("");

    component.deliver([ready]);
    flushSync();

    expect(row()).toBe(ready.externalRef);
  });
});
