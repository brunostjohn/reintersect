import type { ReactNode } from "react";

const NO_BREAK_SPACE = " ";

const NUMBER_AND_UNIT = /(\d) (min|h|AM|PM)\b/gu;

const SEPARATOR = / · /gu;

const LAST_SPACE = / (?=\S+$)/u;

export const keepTogether = (children: ReactNode) =>
  typeof children === "string"
    ? children
        .replace(NUMBER_AND_UNIT, `$1${NO_BREAK_SPACE}$2`)
        .replace(SEPARATOR, `${NO_BREAK_SPACE}· `)
    : children;

export const withoutWidow = (children: ReactNode) =>
  typeof children === "string" ? children.replace(LAST_SPACE, NO_BREAK_SPACE) : children;
