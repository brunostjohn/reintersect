import type { ReintersectComponent } from "@/runtime/types";
import type { ReintersectChildrenProps, ReintersectElement, RuntimeProps } from "./types";
import { createFragmentElement, createIntrinsicElement, isReintersectElement } from "./ast";

const isRuntimeProps = (value: unknown): value is RuntimeProps =>
  typeof value === "object" && value !== null;

const renderElement = <Props>(
  type: ReintersectComponent<Props> | string,
  props: Props | null | undefined,
): ReintersectElement => {
  if (typeof type === "function") {
    const result = type(props ?? ({} as Props));
    return isReintersectElement(result) ? result : createFragmentElement(result);
  }

  const runtimeProps: RuntimeProps = isRuntimeProps(props) ? props : {};
  const { children, ...properties } = runtimeProps;
  return createIntrinsicElement(type, properties, children);
};

/** Creates an element for TypeScript's automatic JSX runtime. */
export function jsx<Props>(
  type: ReintersectComponent<Props>,
  props: Props | null,
  key?: unknown,
): ReintersectElement;
export function jsx<Props>(
  type: ReintersectComponent<Props> | string,
  props: Props | null,
  _key?: unknown,
): ReintersectElement {
  return renderElement(type, props);
}

/** Creates an element with multiple static children for the automatic JSX runtime. */
export const jsxs: typeof jsx = jsx;

/** Preserves a group of children without introducing a document node. */
export const Fragment = (props: ReintersectChildrenProps): ReintersectElement => {
  const { children, ...properties } = props as RuntimeProps;
  return createFragmentElement(children, properties);
};

export type { JSX, ReintersectComponent } from "@/runtime/types";
