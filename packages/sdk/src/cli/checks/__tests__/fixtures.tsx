import type { ActionIconName, IconName } from "@reintersect/sdk/components";
import type { SectionHandle } from "#components/handles";
import { createReintersectApp, defineAction, defineBlock } from "@reintersect/sdk/app";
import {
  Actions,
  Block,
  Button,
  DateTimePicker,
  Form,
  Section,
  Text,
  TextInput,
} from "@reintersect/sdk/components";
import { z } from "zod";

const status = z.enum(["open", "approved"]);

const approve = defineAction(
  "approve",
  { input: z.object({ note: z.string() }), state: z.object({ status }) },
  async () => ({ state: { status: "approved" } }),
);

export const Review = defineBlock({
  type: "review",
  title: "Review",
  icon: "check",
  props: z.object({ title: z.string(), owner: z.string().optional() }),
  state: z.object({ status, due: z.iso.datetime().optional() }),
  initialState: { status: "open" },
  sections: ["details"],
  actions: { approve },
}).render(async (props, { actions, sections, state }) => (
  <Block summary={`${props.title}: ${state.status}`}>
    <Text>{props.owner === undefined ? props.title : `${props.title} by ${props.owner}`}</Text>
    <Section handle={sections.details} title="Details">
      <Form action={actions.approve} submitLabel="Approve">
        {(fields) => <TextInput field={fields.note} label="Note" />}
      </Form>
    </Section>
    <Actions>
      <Button type="toggle" label="Details" icon="info" section={sections.details} />
    </Actions>
  </Block>
));

export const goodApp = createReintersectApp({ name: "Reviews", slug: "reviews" }).addBlock(Review);

export const Crashing = defineBlock({
  type: "crashing",
  props: z.object({ title: z.string(), owner: z.string().optional() }),
  state: z.object({}),
  initialState: {},
}).render((props) => {
  const owner = props.owner as string;

  return (
    <Block summary={props.title}>
      <Text>{owner.toUpperCase()}</Text>
    </Block>
  );
});

const schedule = defineAction(
  "schedule",
  { input: z.object({ when: z.string(), notify: z.boolean() }), state: z.object({}) },
  async () => ({ notice: "Scheduled" }),
);

export const Scheduler = defineBlock({
  type: "scheduler",
  props: z.object({ title: z.string() }),
  state: z.object({}),
  initialState: {},
  actions: { schedule },
}).render(async (props, { actions }) => (
  <Block summary={props.title}>
    <Form action={actions.schedule} submitLabel="Schedule">
      {(fields) => <DateTimePicker field={fields.when} label="When" />}
    </Form>
  </Block>
));

const borrowedHandle: SectionHandle = { "~reintersect/section": "details" };

export const Borrower = defineBlock({
  type: "borrower",
  props: z.object({ title: z.string() }),
  state: z.object({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={props.title}>
    <Section handle={borrowedHandle} title="Details">
      <Text>{props.title}</Text>
    </Section>
    <Actions>
      <Button type="toggle" label="Details" section={borrowedHandle} />
    </Actions>
  </Block>
));

export const Iconic = defineBlock({
  type: "iconic",
  icon: "not-an-icon" as IconName,
  props: z.object({ title: z.string() }),
  state: z.object({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={props.title}>
    <Actions>
      <Button
        type="link"
        label="Open"
        icon={"sparkles-galore" as ActionIconName}
        href="https://example.com"
      />
    </Actions>
  </Block>
));

export const Nesting = defineBlock({
  type: "nesting",
  props: z.object({ title: z.string() }),
  state: z.object({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={props.title}>
    <Review title={props.title} />
  </Block>
));

const writeStdout = (text: string) => Reflect.get(globalThis, "process").stdout.write(text);

export const Chatty = defineBlock({
  type: "chatty",
  props: z.object({ title: z.string() }),
  state: z.object({}),
  initialState: {},
}).render((props) => {
  // biome-ignore lint/suspicious/noConsole: the fixture app logs like a customer app would
  console.log("render noise");
  writeStdout("raw render noise\n");

  return (
    <Block summary={props.title}>
      <Text>{props.title}</Text>
    </Block>
  );
});
