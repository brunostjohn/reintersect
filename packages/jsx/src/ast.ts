import type { ReintersectComponentResult } from "#runtime/types";
import type { ReintersectChild, ReintersectElement, RuntimeProps } from "./types";

const NO_CHILDREN: ReadonlyArray<ReintersectChild> = Object.freeze([]);

export const REINTERSECT_ELEMENT_SYMBOL = Symbol.for("@reintersect/jsx/element");

export type StructuralElementKind = "catalog" | "fragment" | "intrinsic" | "mark" | "node";

export interface StructuralElement extends ReintersectElement {
  readonly children: ReadonlyArray<ReintersectChild>;
  readonly kind: StructuralElementKind;
  readonly name: string;
  readonly properties: unknown;
}

export interface ComponentElement extends ReintersectElement {
  readonly children: ReadonlyArray<ReintersectChild>;
  readonly kind: "component";
  readonly name: string;
  readonly properties: unknown;
  readonly type: (props: never) => ReintersectComponentResult;
}

export type InternalElement = ComponentElement | StructuralElement;

interface CreateElementOptions {
  readonly children?: ReintersectChild;
  readonly kind: StructuralElementKind;
  readonly name: string;
  readonly properties?: unknown;
}

const createElement = ({ children, kind, name, properties = {} }: CreateElementOptions) =>
  Object.freeze({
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

export const createCatalogElement = (name: string, props: object) => {
  const { children, ...properties } = props as RuntimeProps;
  return createElement({ children, kind: "catalog", name, properties });
};

export const createComponentElement = (
  type: (props: never) => ReintersectComponentResult,
  properties: unknown,
) =>
  Object.freeze({
    [REINTERSECT_ELEMENT_SYMBOL]: true,
    children: NO_CHILDREN,
    kind: "component",
    name: type.name || "anonymous",
    properties,
    type,
  }) as unknown as ReintersectElement;

export const isReintersectElement = (value: unknown): value is ReintersectElement =>
  typeof value === "object" &&
  value !== null &&
  REINTERSECT_ELEMENT_SYMBOL in value &&
  (value as { readonly [REINTERSECT_ELEMENT_SYMBOL]?: unknown })[REINTERSECT_ELEMENT_SYMBOL] ===
    true;

export const inspectElement = (element: ReintersectElement): InternalElement =>
  element as InternalElement;
