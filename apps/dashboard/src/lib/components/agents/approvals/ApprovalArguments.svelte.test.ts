import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it } from "vitest";
import ApprovalArguments from "./ApprovalArguments.svelte";

const entries = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    label: `field_${index + 1}`,
    value: `value ${index + 1}`,
  }));

beforeEach(cleanup);

describe("ApprovalArguments", () => {
  it("shows every argument when there are only a few", () => {
    render(ApprovalArguments, { props: { entries: entries(7) } });

    expect(screen.getAllByRole("term")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /more argument/ })).toBeNull();
  });

  it("says how many arguments are folded away and reveals all of them", async () => {
    render(ApprovalArguments, { props: { entries: entries(10) } });

    expect(screen.getAllByRole("term")).toHaveLength(6);

    await fireEvent.click(screen.getByRole("button", { name: "Show 4 more arguments" }));

    expect(screen.getAllByRole("term")).toHaveLength(10);
    expect(screen.getByText("value 10")).toBeTruthy();
  });

  it("keeps a long value whole and lets it be expanded", async () => {
    const long = `${"a very long value ".repeat(40)}end of the value`;

    render(ApprovalArguments, { props: { entries: [{ label: "body", value: long }] } });

    expect(screen.getByText((text) => text.endsWith("end of the value"))).toBeTruthy();

    const toggle = screen.getByRole("button", { name: "Show all" });

    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(toggle);

    expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
  });
});
