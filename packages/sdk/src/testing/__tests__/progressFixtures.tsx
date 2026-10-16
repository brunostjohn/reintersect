import type { InvocationOutcomeAnswer } from "@reintersect/sdk/testing";
import { defineBlock } from "@reintersect/sdk/app";
import { Block, Text } from "@reintersect/sdk/components";
import { type } from "arktype";
import { Array } from "effect";

export const DeployStatus = type("'queued' | 'building' | 'deploying' | 'live'");

export type DeployStatus = typeof DeployStatus.infer;

export const Deploy = defineBlock({
  type: "deploy",
  props: type({ service: "string", status: DeployStatus }),
  state: type({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={`${props.service} is ${props.status}`}>
    <Text>{props.status}</Text>
  </Block>
));

export const Release = defineBlock({
  type: "release",
  props: type({ version: "string" }),
  state: type({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={props.version}>
    <Text>{props.version}</Text>
  </Block>
));

export const step = (status: DeployStatus) => ({
  visibility: "public" as const,
  block: Deploy.insert({ service: "api", status }),
});

export const statusesOf = (answers: ReadonlyArray<InvocationOutcomeAnswer>) =>
  Array.map(answers, (answer) => answer.block?.props.status ?? answer.notice?.text);

export const FAILURE_NOTICE = { tone: "danger", text: "Couldn't finish this. Try again." };
