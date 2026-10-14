import { Option, pipe, Schema } from "effect";
import { CIRCLE_CHAT_FLAG, CIRCLE_CHAT_NOTIFICATIONS_FLAG } from "./circleChat";

export const E2E_SWITCHABLE_FLAGS = [CIRCLE_CHAT_FLAG, CIRCLE_CHAT_NOTIFICATIONS_FLAG] as const;

export type E2eSwitchableFlag = (typeof E2E_SWITCHABLE_FLAGS)[number];

const E2eSwitchableFlagsSchema = Schema.Array(Schema.Literal(...E2E_SWITCHABLE_FLAGS));

export const E2eFlagSwitchSchema = Schema.parseJson(
  Schema.Struct({
    e2eFlagsOff: Schema.optionalWith(E2eSwitchableFlagsSchema, { default: () => [] }),
    e2eWorkerFlagsOn: Schema.optionalWith(E2eSwitchableFlagsSchema, { default: () => [] }),
  }),
);

export type E2eFlagSwitch = typeof E2eFlagSwitchSchema.Type;

const NO_E2E_FLAG_SWITCH: E2eFlagSwitch = { e2eFlagsOff: [], e2eWorkerFlagsOn: [] };

export const e2eFlagSwitchOf = (organizationMetadata: string | null) =>
  pipe(
    Option.fromNullable(organizationMetadata),
    Option.flatMap(Schema.decodeOption(E2eFlagSwitchSchema)),
    Option.getOrElse(() => NO_E2E_FLAG_SWITCH),
  );
