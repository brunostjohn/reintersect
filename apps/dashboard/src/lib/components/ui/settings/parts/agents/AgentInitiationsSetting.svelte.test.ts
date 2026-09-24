import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentInitiationsSetting from "$lib/components/ui/settings/parts/agents/AgentInitiationsSetting.svelte";

const renderSetting = (enabled: boolean | undefined, pending = false) => {
  const onChange = vi.fn();

  render(AgentInitiationsSetting, { props: { enabled, pending, onChange } });

  return onChange;
};

const toggle = () => screen.getByRole("switch");

afterEach(cleanup);

describe("AgentInitiationsSetting", () => {
  it("shows nothing until the member row arrives", () => {
    renderSetting(undefined);

    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("names the switch after what it does and reflects the member's choice", () => {
    renderSetting(true);

    expect(toggle().getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByText("Let your agents start conversations with you", { exact: false }),
    ).toBeTruthy();
    expect(screen.getByText(/due or about to expire/)).toBeTruthy();
  });

  it("reports the member turning initiations off", async () => {
    const onChange = renderSetting(true);

    await fireEvent.click(toggle());

    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("reports the member turning initiations back on", async () => {
    const onChange = renderSetting(false);

    expect(toggle().getAttribute("aria-checked")).toBe("false");

    await fireEvent.click(toggle());

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("holds the switch still while the change is saving", async () => {
    const onChange = renderSetting(true, true);

    expect(toggle().hasAttribute("disabled")).toBe(true);

    await fireEvent.click(toggle());

    expect(onChange).not.toHaveBeenCalled();
  });
});
