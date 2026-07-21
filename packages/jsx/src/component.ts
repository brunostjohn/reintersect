import type { ReintersectChild, ReintersectElement } from "./types";
import { createMarkElement, createNodeElement } from "./ast";

interface ComponentProps {
  readonly children?: unknown;
  readonly [name: string]: unknown;
}

const splitProps = (props: object) => {
  const { children, ...properties } = props as ComponentProps;
  return { children, properties };
};

export const node = (name: string, props: object): ReintersectElement => {
  const { children, properties } = splitProps(props);
  return createNodeElement(name, properties, children as ReintersectChild);
};

export const mark = (name: string, props: object): ReintersectElement => {
  const { children, properties } = splitProps(props);
  return createMarkElement(name, properties, children as ReintersectChild);
};
