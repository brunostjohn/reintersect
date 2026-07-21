import type { ReintersectComponent } from "./jsx-runtime";
import { jsx } from "./jsx-runtime";

export * from "./jsx-runtime";

/** Creates an element for TypeScript's automatic development JSX runtime. */
// biome-ignore lint/complexity/useMaxParams: TypeScript's development JSX contract has six parameters
export function jsxDEV<Props>(
  type: ReintersectComponent<Props>,
  props: Props | null,
  key?: unknown,
  isStaticChildren?: boolean,
  source?: unknown,
  self?: unknown,
): ReturnType<typeof jsx>;
// biome-ignore lint/complexity/useMaxParams: TypeScript's development JSX contract has six parameters
export function jsxDEV<Props>(
  type: ReintersectComponent<Props> | string,
  props: Props | null,
  key?: unknown,
  _isStaticChildren?: boolean,
  _source?: unknown,
  _self?: unknown,
): ReturnType<typeof jsx> {
  const render = jsx as unknown as (
    runtimeType: ReintersectComponent<Props> | string,
    runtimeProps: Props | null,
    runtimeKey?: unknown,
  ) => ReturnType<typeof jsx>;
  return render(type, props, key);
}
