import type { Equal, Expect } from "./expect";
import {
  defineAction,
  defineBlock,
  defineEvent,
  defineReference,
  log,
  type Secret,
  secret,
} from "@reintersect/sdk/app";
import { Block, Button, Text } from "@reintersect/sdk/components";
import { z } from "zod";
import { GoNoGo, teamConfig } from "./fixtures";

const env = { VERCEL_TOKEN: secret(), REGION: z.string().default("iad1") };

export const Status = defineBlock({
  type: "status",
  props: z.object({ title: z.string() }),
  state: z.object({ note: z.string() }),
  initialState: { note: "" },
  env,
  config: teamConfig,
}).render((props, { env: blockEnv, config }) => {
  const _token: Expect<Equal<typeof blockEnv.VERCEL_TOKEN, Secret>> = true;
  const _region: Expect<Equal<typeof blockEnv.REGION, string>> = true;
  const _team: Expect<Equal<typeof config.team, string>> = true;
  return (
    <Block summary={`${props.title} for ${config.team} in ${blockEnv.REGION}`}>
      {/* @ts-expect-error a Secret is not a JSX child */}
      <Text>{blockEnv.VERCEL_TOKEN}</Text>
      {/* @ts-expect-error a Secret is not a string prop */}
      <Button type="copy" label="Copy token" copy={blockEnv.VERCEL_TOKEN} />
      {/* @ts-expect-error a Secret cannot be the summary */}
      <Block summary={blockEnv.VERCEL_TOKEN} />
      <Text>{blockEnv.VERCEL_TOKEN.reveal()}</Text>
    </Block>
  );
});

export const rotate = defineAction(
  "rotate",
  { state: z.object({ note: z.string() }), env, config: teamConfig, scopes: ["replies:write"] },
  async ({ env: actionEnv, config, reintersect }) => {
    await fetch("https://api.vercel.com/v2/user", {
      headers: { authorization: `Bearer ${actionEnv.VERCEL_TOKEN.reveal()}` },
    });
    log.info("rotated", { team: config.team, region: actionEnv.REGION });
    // @ts-expect-error the SDK log helper rejects secrets as fields
    log.info("rotated", { token: actionEnv.VERCEL_TOKEN });
    // @ts-expect-error the SDK log helper rejects secrets as messages
    log.error(actionEnv.VERCEL_TOKEN);
    await reintersect.replies.create({
      conversationId: "c_1",
      // @ts-expect-error a Secret cannot be reply content
      content: actionEnv.VERCEL_TOKEN,
    });
    return { state: { note: config.team } };
  },
);

defineAction(
  "secret-state",
  { state: z.object({ note: z.string() }), env },
  // @ts-expect-error a Secret cannot be stored in block state
  async ({ env: actionEnv }) => ({ state: { note: actionEnv.VERCEL_TOKEN } }),
);

defineAction(
  "secret-notice",
  { env },
  // @ts-expect-error a Secret cannot be a notice
  async ({ env: actionEnv }) => ({ notice: actionEnv.VERCEL_TOKEN }),
);

export const OnPublished = defineEvent(
  "decision.published",
  { env, config: teamConfig, blocks: { GoNoGo }, scopes: ["blocks:write"] },
  async ({ decision, env: eventEnv, config, reintersect }) => {
    const _team: Expect<Equal<typeof config.team, string>> = true;
    await reintersect.blocks.insert(GoNoGo, {
      conversationId: decision.id,
      // @ts-expect-error a Secret cannot be a block prop
      props: { title: eventEnv.VERCEL_TOKEN },
    });
  },
);

export const Project = defineReference("project", {
  patterns: { project: "https://vercel.com/:team/:project" },
  env,
  config: teamConfig,
  resolve: async ({ params, env: referenceEnv, config }) => ({
    externalId: params.project,
    title: params.project,
    subtitle: `${config.team} / ${referenceEnv.REGION}`,
  }),
});

defineReference("leaky", {
  patterns: { team: "https://vercel.com/:team" },
  env,
  // @ts-expect-error a Secret cannot be a reference title (reported on the arrow)
  resolve: async ({ env: referenceEnv }) => ({ externalId: "x", title: referenceEnv.VERCEL_TOKEN }),
});
