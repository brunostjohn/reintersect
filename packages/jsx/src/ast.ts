import type { ReintersectChild, ReintersectElement } from "./types";

declare const __REINTERSECT_JSX_NAMESPACE__: string | undefined;

const REINTERSECT_ELEMENT_FAMILY_SYMBOL = Symbol.for("@reintersect/jsx/element-family");
const REINTERSECT_JSX_NAMESPACE =
  typeof __REINTERSECT_JSX_NAMESPACE__ === "string"
    ? __REINTERSECT_JSX_NAMESPACE__
    : "@reintersect/jsx";

export const REINTERSECT_ELEMENT_SYMBOL = Symbol.for(`${REINTERSECT_JSX_NAMESPACE}/element`);

export type InternalElementKind = "fragment" | "intrinsic" | "mark" | "node";

export interface InternalElement extends ReintersectElement {
  readonly children: ReadonlyArray<ReintersectChild>;
  readonly kind: InternalElementKind;
  readonly name: string;
  readonly properties: unknown;
}

interface CreateElementOptions {
  readonly children?: ReintersectChild;
  readonly kind: InternalElementKind;
  readonly name: string;
  readonly properties?: unknown;
}

const createElement = ({ children, kind, name, properties = {} }: CreateElementOptions) =>
  Object.freeze({
    [REINTERSECT_ELEMENT_FAMILY_SYMBOL]: true,
    [REINTERSECT_ELEMENT_SYMBOL]: true,
    children: Object.freeze(children === undefined ? [] : [children]),
    kind,
    name,
    properties,
  }) as unknown as ReintersectElement;

export const createNodeElement = (name: string, properties: unknown, children?: ReintersectChild) =>
  createElement({ children, kind: "node", name, properties });

export const createMarkElement = (name: string, properties: unknown, children?: ReintersectChild) =>
  createElement({ children, kind: "mark", name, properties });

export const createFragmentElement = (children?: ReintersectChild, properties: unknown = {}) =>
  createElement({ children, kind: "fragment", name: "fragment", properties });

export const createIntrinsicElement = (
  name: string,
  properties: unknown,
  children?: ReintersectChild,
) => createElement({ children, kind: "intrinsic", name, properties });

export const isReintersectElement = (value: unknown): value is ReintersectElement =>
  typeof value === "object" &&
  value !== null &&
  REINTERSECT_ELEMENT_SYMBOL in value &&
  (value as { readonly [REINTERSECT_ELEMENT_SYMBOL]?: unknown })[REINTERSECT_ELEMENT_SYMBOL] ===
    true;

export const isReintersectElementFromAnotherRuntime = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  REINTERSECT_ELEMENT_FAMILY_SYMBOL in value &&
  !isReintersectElement(value);

export const inspectElement = (element: ReintersectElement): InternalElement =>
  element as InternalElement;
