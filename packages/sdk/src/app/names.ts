import {
  ReintersectAppActionNameSchema,
  ReintersectAppBlockTypeSchema,
  ReintersectAppCommandNameSchema,
  ReintersectAppKeySchema,
  ReintersectAppReferenceKindSchema,
  ReintersectAppSlugSchema,
} from "@reintersect/api/apps";
import { Array, Option, Schema } from "effect";

const SECTION_NAME = /^[A-Za-z0-9_-]{1,48}$/u;

const NAME_RULES = {
  "block type": { valid: Schema.is(ReintersectAppBlockTypeSchema), rule: "[a-z0-9-]{1,48}" },
  "reference kind": {
    valid: Schema.is(ReintersectAppReferenceKindSchema),
    rule: "[a-z0-9-]{1,48}",
  },
  "action name": { valid: Schema.is(ReintersectAppActionNameSchema), rule: "[a-z0-9_.-]{1,64}" },
  "message action id": { valid: Schema.is(ReintersectAppKeySchema), rule: "[A-Za-z0-9_.-]{1,64}" },
  "command name": {
    valid: Schema.is(ReintersectAppCommandNameSchema),
    rule: "[a-z][a-z0-9-]{0,31}",
  },
  "option name": { valid: Schema.is(ReintersectAppKeySchema), rule: "[A-Za-z0-9_.-]{1,64}" },
  "input name": { valid: Schema.is(ReintersectAppKeySchema), rule: "[A-Za-z0-9_.-]{1,64}" },
  "choice value": { valid: Schema.is(ReintersectAppKeySchema), rule: "[A-Za-z0-9_.-]{1,64}" },
  "pattern id": { valid: Schema.is(ReintersectAppKeySchema), rule: "[A-Za-z0-9_.-]{1,64}" },
  "section name": {
    valid: (value: string) => SECTION_NAME.test(value),
    rule: "[A-Za-z0-9_-]{1,48}",
  },
  "app slug": { valid: Schema.is(ReintersectAppSlugSchema), rule: "[a-z0-9-]{3,32}" },
} as const;

export const assertName = (kind: keyof typeof NAME_RULES, value: string) => {
  const { rule, valid } = NAME_RULES[kind];

  if (!valid(value)) throw new TypeError(`The ${kind} "${value}" must match ${rule}.`);
  return value;
};

export const assertUnique = (kind: string, values: ReadonlyArray<string>) => {
  const duplicate = Array.findFirst(values, (value, index) => values.indexOf(value) !== index);

  if (Option.isSome(duplicate)) {
    throw new TypeError(`The ${kind} "${duplicate.value}" is used more than once.`);
  }
};

export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 32);
