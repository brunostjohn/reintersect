import { Registry } from "@effect-atom/atom";
import { act, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, test } from "vitest";
import RuntimeTest from "#lib/__test__/runtime/RuntimeTest.svelte";
import ReadValueFromAtom from "#lib/__test__/useAtomValue/ReadValueFromAtom/Index.svelte";
import ReadValueWithTransformFn from "#lib/__test__/useAtomValue/ReadValueWithTransformFn/Index.svelte";
import UpdateWhenValueChanges from "#lib/__test__/useAtomValue/UpdateWhenValueChanges/Index.svelte";
import { atom as updateWhenValueChangesAtom } from "#lib/__test__/useAtomValue/UpdateWhenValueChanges/TestComponent.svelte";
import WorkWithComputedAtom from "#lib/__test__/useAtomValue/WorkWithComputedAtom/Index.svelte";

describe("atom-svelte", () => {
  let registry: Registry.Registry;

  beforeEach(() => {
    registry = Registry.make();
  });

  describe("runtime", () => {
    test("can inject test layers", () => {
      render(RuntimeTest);

      expect(screen.getByTestId("value").textContent).toBe("69");
    });
  });

  describe("useAtomValue", () => {
    test("should read value from simple Atom", () => {
      render(ReadValueFromAtom);

      expect(screen.getByTestId("value").textContent).toBe("42");
    });

    test("should read value with transform function", () => {
      render(ReadValueWithTransformFn);

      expect(screen.getByTestId("value").textContent).toBe("84");
    });

    test("should update when Atom value changes", async () => {
      render(UpdateWhenValueChanges, { registry });

      expect(screen.getByTestId("value").textContent).toBe("initial");

      await act(() => {
        registry.set(updateWhenValueChangesAtom, "updated");
      });

      await waitFor(() => expect(screen.getByTestId("value").textContent).toBe("updated"));
    });

    test("should work with computed Atom", () => {
      render(WorkWithComputedAtom);

      expect(screen.getByTestId("value").textContent).toBe("20");
    });
  });
});
