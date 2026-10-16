import {
  createReintersectApp,
  defineBlock,
  defineCommand,
  defineMessageAction,
  type MessageActionContextData,
} from "@reintersect/sdk/app";
import { Block, Bold, Header, Icon, Paragraph, Status } from "@reintersect/sdk/components";
import { z } from "zod";

const DeployStatus = z.enum(["queued", "building", "deploying", "live"]);

const DEPLOY_STAGES = ["queued", "building", "deploying", "live"] as const;

const STATUS_LABELS = {
  queued: "Queued",
  building: "Building",
  deploying: "Deploying",
  live: "Live",
} as const;

const STATUS_STATES = {
  queued: "queued",
  building: "running",
  deploying: "running",
  live: "success",
} as const;

export const Deploy = defineBlock({
  type: "deploy",
  title: "Deployment",
  icon: "rocket",
  props: z.object({ service: z.string(), environment: z.string(), status: DeployStatus }),
  state: z.object({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={`${props.service} to ${props.environment}: ${STATUS_LABELS[props.status]}`}>
    <Header
      leading={<Icon name="rocket" />}
      trailing={<Status state={STATUS_STATES[props.status]} label={STATUS_LABELS[props.status]} />}
    >
      {props.service} to {props.environment}
    </Header>
  </Block>
));

const oneSecond = () => new Promise<void>((resolve) => setTimeout(resolve, 1000));

export const deployCommand = (nextStage: () => Promise<void>) =>
  defineCommand(
    "deploy",
    {
      description: "Deploy a service",
      options: z.object({
        service: z.string().describe("Service to deploy"),
        environment: z.enum(["production", "staging"]).describe("Where it goes"),
        quiet: z.boolean().optional().describe("Only show the result to me"),
      }),
    },
    async function* ({ options }) {
      for (const status of DEPLOY_STAGES) {
        if (status !== "queued") await nextStage();
        yield {
          visibility: options.quiet === true ? "private" : "public",
          content: (
            <Paragraph>
              {STATUS_LABELS[status]}: <Bold>{options.service}</Bold> to {options.environment}.
            </Paragraph>
          ),
          block: Deploy.insert({
            service: options.service,
            environment: options.environment,
            status,
          }),
        };
      }
    },
  );

export const DeployCommand = deployCommand(oneSecond);

const recapOf = (context: MessageActionContextData<"conversation">) => {
  switch (context.level) {
    case "conversation":
      return context.conversation === undefined
        ? `${context.surrounding?.length ?? 0} messages around this one`
        : `${context.conversation.title}: ${context.conversation.messages.length} messages`;
    case "thread":
      return `${context.thread.length} messages in this thread`;
    case "message":
      return context.message.text;
  }
};

export const Recap = defineMessageAction(
  "recap",
  { label: "Recap the conversation", icon: "list", context: "conversation" },
  ({ context, defer }) =>
    defer(async () => ({
      visibility: "private",
      content: <Paragraph>{recapOf(context)}</Paragraph>,
    })),
);

export const app = createReintersectApp({ name: "Playground" })
  .addBlock(Deploy)
  .addCommand(DeployCommand)
  .addMessageAction(Recap);
