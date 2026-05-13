import "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    pgliteSnapshot: Uint8Array<ArrayBuffer>;
  }
}
