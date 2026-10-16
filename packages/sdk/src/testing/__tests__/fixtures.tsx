import {
  choice,
  createReintersectApp,
  defineAction,
  defineBlock,
  defineCommand,
  defineEvent,
  defineMessageAction,
  defineReference,
  member,
} from "@reintersect/sdk/app";
import {
  Actions,
  Block,
  Button,
  ChoiceGroup,
  Form,
  Paragraph,
  Select,
  Text,
  TextInput,
} from "@reintersect/sdk/components";
import { z } from "zod";

const status = z.enum(["open", "approved", "closed"]);

const LaunchState = z.object({ status, note: z.string().optional(), go: z.number().optional() });

const approve = defineAction(
  "approve",
  { args: z.object({ by: z.string() }), state: LaunchState },
  async ({ actor, args }) => ({
    state: { status: "approved" as const },
    notice: { tone: "success" as const, text: `Approved by ${args.by} for ${actor?.name}` },
  }),
);

const close = defineAction("close", { state: LaunchState, destructive: true }, async () => ({
  state: { status: "closed" as const },
  final: { summary: "Launch closed" },
}));

const note = defineAction(
  "note",
  { input: z.object({ text: z.string() }), state: LaunchState },
  async ({ input }) =>
    input.text.length === 0
      ? { fieldErrors: { text: "Write a note first" } }
      : { state: { note: input.text }, revalidate: true },
);

const count = defineAction(
  "count",
  { state: LaunchState, inputs: { verdict: choice(["go", "nogo"]) } },
  async ({ tallies }) => ({ state: { go: tallies.verdict.go } }),
);

const owners = defineAction("owners", { readOnly: true }, async ({ query }) => ({
  options: [{ value: "ada", label: `Ada ${query}` }],
}));

const crash = defineAction("crash", {}, () => {
  throw new Error("the database password is hunter2");
});

export const Launch = defineBlock({
  type: "launch",
  insertable: true,
  reopenable: true,
  staleAfter: 60,
  props: z.object({ title: z.string() }),
  state: LaunchState,
  initialState: { status: "open" },
  inputs: { verdict: choice(["go", "nogo"]) },
  actions: { approve, close, note, count, owners, crash },
}).render((props, { actions, inputs, state }) => (
  <Block summary={`${props.title} is ${state.status}`}>
    <Text>{`${props.title}: ${state.status}${state.note === undefined ? "" : ` (${state.note})`}`}</Text>
    <Text>{`Go votes ${state.go ?? 0}`}</Text>
    <ChoiceGroup
      input={inputs.verdict}
      label="Verdict"
      labels={{ go: "Go", nogo: "No go" }}
      results="integration"
      onChange={actions.count}
    />
    <Form action={actions.note} submitLabel="Save note">
      {(fields) => <TextInput field={fields.text} label="Note" />}
    </Form>
    <Actions>
      <Button label="Approve" action={actions.approve.with({ by: "button" })} />
      <Button label="Crash" action={actions.crash} />
      <Button
        audience="creator"
        label="Close"
        action={actions.close}
        confirm={{ title: "Close the launch?" }}
      />
    </Actions>
  </Block>
));

const pick = defineAction(
  "pick",
  { input: z.object({ owner: z.string() }), state: z.object({ owner: z.string().optional() }) },
  async ({ input }) => ({ state: { owner: input.owner } }),
);

export const Picker = defineBlock({
  type: "picker",
  props: z.object({}),
  state: z.object({ owner: z.string().optional() }),
  initialState: {},
  actions: { owners, pick },
}).render((_, { actions, state }) => (
  <Block summary={`Owner ${state.owner ?? "unset"}`}>
    <Form action={actions.pick} submitLabel="Pick">
      {(fields) => <Select field={fields.owner} label="Owner" options={actions.owners} />}
    </Form>
  </Block>
));

const Ticket = defineReference("ticket", {
  patterns: { ticket: "https://tickets.example.com/t/:id" },
  block: Launch,
  resolve: ({ params }) =>
    params.id === "404"
      ? { access: "notFound" as const }
      : {
          externalId: params.id,
          title: `Ticket ${params.id}`,
          block: { props: { title: `Ticket ${params.id}` } },
        },
  search: async ({ query }) => [
    { url: "https://tickets.example.com/t/1", title: `Found ${query}` },
  ],
});

const OnDecision = defineEvent(
  "decision.published",
  { scopes: ["blocks:write", "notifications:write"], blocks: { Launch } },
  async ({ decision, reintersect, waitUntil }) => {
    await reintersect.blocks.update(Launch, decision.id, { state: { status: "approved" } });
    waitUntil(reintersect.notifications.send({ memberId: "member_grace", text: decision.title }));
  },
);

export const app = createReintersectApp({ name: "Launches" })
  .addBlock(Launch)
  .addBlock(Picker)
  .addReference(Ticket)
  .addEvent(OnDecision)
  .addMessageAction(
    defineMessageAction("launch", { label: "Launch" }, async ({ message }) => ({
      visibility: "public",
      block: Launch.insert({ title: message.text }),
    })),
  )
  .addMessageAction(
    defineMessageAction(
      "recap",
      { label: "Recap", context: "conversation" },
      ({ context, defer }) =>
        defer(async () => ({
          visibility: "private",
          content: (
            <Paragraph>
              {context.level === "conversation"
                ? (context.conversation?.title ?? "Chat")
                : "Message"}
            </Paragraph>
          ),
        })),
    ),
  )
  .addCommand(
    defineCommand(
      "launch",
      {
        description: "Start a launch",
        options: z.object({
          title: z.string().describe("Launch title"),
          owner: member(z.object({ memberId: z.string(), name: z.string() }))
            .optional()
            .describe("Owner"),
        }),
      },
      ({ options }) => ({
        visibility: "public",
        content: (
          <Paragraph>{`Starting ${options.title} for ${options.owner?.name ?? "nobody"}`}</Paragraph>
        ),
        block: Launch.insert({ title: options.title }),
      }),
    ),
  );
