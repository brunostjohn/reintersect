const mockGetRandomValues = jest.fn((bytes) => bytes.fill(7));

jest.mock("expo-crypto", () => ({ getRandomValues: mockGetRandomValues }));

const { installSecureRandom } = require("./secureRandom");
const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");

afterEach(() => {
  if (originalDescriptor) {
    Object.defineProperty(globalThis, "crypto", originalDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "crypto");
  }
});

it("installs secure native randomness when the runtime has no crypto object", () => {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
  installSecureRandom();
  const bytes = new Uint8Array(4);
  expect(globalThis.crypto.getRandomValues(bytes)).toBe(bytes);
  expect([...bytes]).toEqual([7, 7, 7, 7]);
});

it("retains other methods on an existing crypto object", () => {
  const digest = jest.fn();
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { digest },
  });
  installSecureRandom();
  expect(globalThis.crypto.digest).toBe(digest);
  expect(globalThis.crypto.getRandomValues).toBe(mockGetRandomValues);
});

it("does not replace an existing secure random implementation", () => {
  const existing = jest.fn();
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: existing },
  });
  installSecureRandom();
  expect(globalThis.crypto.getRandomValues).toBe(existing);
});
