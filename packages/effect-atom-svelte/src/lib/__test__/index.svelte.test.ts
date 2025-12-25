import { Registry } from "@effect-atom/atom";
import { beforeEach, describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/svelte";
import RuntimeTest from "./runtime/RuntimeTest.svelte";
import ReadValueFromAtom from "./useAtomValue/ReadValueFromAtom/Index.svelte";
import ReadValueWithTransformFn from "./useAtomValue/ReadValueWithTransformFn/Index.svelte";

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
      //
    });

    test("should work with computed Atom", () => {
      //
    });

    test("suspense success", () => {
      //
    });
  });
});
