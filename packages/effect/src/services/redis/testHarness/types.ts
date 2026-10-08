import type { vi } from "vitest";

export interface RedisMock {
  readonly del: ReturnType<typeof vi.fn>;
  readonly duplicate: ReturnType<typeof vi.fn>;
  readonly exists: ReturnType<typeof vi.fn>;
  readonly get: ReturnType<typeof vi.fn>;
  readonly getdel: ReturnType<typeof vi.fn>;
  readonly getBuffer: ReturnType<typeof vi.fn>;
  readonly off: ReturnType<typeof vi.fn>;
  readonly on: ReturnType<typeof vi.fn>;
  readonly ping: ReturnType<typeof vi.fn>;
  readonly publish: ReturnType<typeof vi.fn>;
  readonly quit: ReturnType<typeof vi.fn>;
  readonly scan: ReturnType<typeof vi.fn>;
  readonly set: ReturnType<typeof vi.fn>;
  readonly subscribe: ReturnType<typeof vi.fn>;
  readonly unlink: ReturnType<typeof vi.fn>;
  readonly unsubscribe: ReturnType<typeof vi.fn>;
}
