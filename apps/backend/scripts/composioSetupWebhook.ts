import { Composio } from "@composio/core";

const composio = new Composio({
  apiKey: process.env.COMPOSIO_API_KEY,
});

const getWebhookUrl = () => {
  if (process.env.INFISICAL_ENV === "production") {
    return "https://api.reintersect.com/integrations/composio/webhook";
  }

  if (process.env.INFISICAL_ENV === "staging") {
    return "https://dev.api-internal.corp.reintersect.com/integrations/composio/webhook";
  }

  return "https://reintersect.com/integrations/composio/webhook";
};

const webhook = await composio.triggers.setWebhookSubscription({
  webhookUrl: getWebhookUrl(),
});

console.log("Webhook subscription set for", process.env.INFISICAL_ENV, {
  id: webhook.id,
  webhookUrl: webhook.webhookUrl,
  version: webhook.version,
  enabledEvents: webhook.enabledEvents,
});
