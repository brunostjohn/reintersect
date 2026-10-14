import { afterAll, beforeAll } from "vitest";

const VIEWPORT = { offsetHeight: 600, offsetWidth: 900 } as const;

const MEASURED = Object.keys(VIEWPORT) as ReadonlyArray<keyof typeof VIEWPORT>;

export const stubPageRowsViewport = () => {
  beforeAll(() => {
    for (const property of MEASURED) {
      Object.defineProperty(HTMLElement.prototype, property, {
        configurable: true,
        get: () => VIEWPORT[property],
      });
    }
  });

  afterAll(() => {
    for (const property of MEASURED) Reflect.deleteProperty(HTMLElement.prototype, property);
  });
};
