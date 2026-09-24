import type { JSONContent } from "@tiptap/core";
import type { ResourceRow } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PostResourceRowTest from "./PostResourceRow.test.svelte";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

const ISSUE: ResourceRow = {
  provider: "Linear",
  externalRef: "linear:issue:PLT-418",
  url: "https://linear.app/reintersect/issue/PLT-418",
  title: "Write the manual replica reset runbook",
  savedTitle: null,
  state: "In Progress",
  stateType: "started",
  stateColor: "#f2c94c",
  synced: true,
  group: "linked",
  chip: "linked",
  reason: null,
};

const UNRESOLVABLE: ResourceRow = {
  ...ISSUE,
  provider: "Github",
  externalRef: "github:pr:reintersect/dashboard#1612",
  url: "https://example.com/reintersect/dashboard/pull/1612",
  title: "Keep the replica lag alarm under two minutes",
};

type Harness = { replyContent: () => JSONContent };

const renderRow = async (props: { row?: ResourceRow; composer?: boolean } = {}) => {
  const { component } = render(PostResourceRowTest, { row: ISSUE, ...props });
  await tick();

  return component as unknown as Harness;
};

const openMenu = async (row: ResourceRow) => {
  await fireEvent.click(screen.getByRole("button", { name: `${row.title} actions` }));

  return screen.findByRole("menu");
};

const replyNodes = (content: JSONContent): readonly JSONContent[] =>
  content.content?.[0]?.content ?? [];

afterEach(cleanup);

describe("PostResourceRow insert into reply", () => {
  it("offers the insert above Copy link when the row resolves to a reference", async () => {
    await renderRow();

    const menu = await openMenu(ISSUE);
    const items = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());

    expect(menu.textContent).toContain("Insert into reply");
    expect(items).toEqual(["Open in Linear", "Insert into reply", "Copy link"]);
  });

  it("keeps the insert away when no reply composer is registered", async () => {
    await renderRow({ composer: false });

    const menu = await openMenu(ISSUE);

    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Insert into reply");
  });

  it("keeps the insert away from a row whose link is not a reference", async () => {
    await renderRow({ row: UNRESOLVABLE });

    const menu = await openMenu(UNRESOLVABLE);

    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Insert into reply");
  });

  it("writes the reference into the reply under the name the conversation saved", async () => {
    const harness = await renderRow({ row: { ...ISSUE, savedTitle: "Replica reset runbook" } });

    await openMenu(ISSUE);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Insert into reply" }));
    await tick();

    expect(replyNodes(harness.replyContent())).toEqual([
      {
        type: "externalReference",
        attrs: {
          provider: "linear",
          identifier: "PLT-418",
          url: ISSUE.url,
          title: "Replica reset runbook",
        },
      },
      { type: "text", text: " " },
    ]);
    expect(capture).toHaveBeenCalledWith("external_reference_inserted", {
      provider: "linear",
      source: "resource_ledger",
    });
  });

  it("falls back to the record's title when the saved name is blank", async () => {
    const harness = await renderRow({ row: { ...ISSUE, savedTitle: "  " } });

    await openMenu(ISSUE);
    await fireEvent.click(screen.getByRole("menuitem", { name: "Insert into reply" }));
    await tick();

    expect(replyNodes(harness.replyContent())[0]).toEqual({
      type: "externalReference",
      attrs: { provider: "linear", identifier: "PLT-418", url: ISSUE.url, title: ISSUE.title },
    });
  });
});
