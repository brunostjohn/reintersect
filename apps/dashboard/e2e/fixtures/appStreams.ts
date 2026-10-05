import type { APIRequestContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;
const E2E_DASHBOARD_URL = `http://127.0.0.1:${process.env.STACK_E2E_DASHBOARD_PORT ?? "5177"}`;

interface CreatedAppStream {
  id: string;
  url: string;
}

interface AppStreamEventResponse {
  conversation_id: string;
  created: boolean;
  ok: boolean;
  url: string;
}

interface CreateAppStreamViaApiOptions {
  avatarToolkitSlug?: string;
  name: string;
  page: Page;
  slug: string;
}

export const createAppStreamViaApi = async ({
  avatarToolkitSlug,
  name,
  page,
  slug,
}: CreateAppStreamViaApiOptions) => {
  const response = await page.request.post(`${E2E_BACKEND_URL}/team/${slug}/app-streams`, {
    data: { avatarToolkitSlug, delivery: "digest", name },
    headers: { Origin: E2E_DASHBOARD_URL },
  });
  await expect(response).toBeOK();

  const stream: CreatedAppStream = await response.json();
  return stream;
};

interface PostAppStreamEventOptions {
  body: string;
  name?: string;
  request: APIRequestContext;
  threadKey?: string;
  title?: string;
  url: string;
}

export const postAppStreamEvent = async ({
  body,
  name,
  request,
  threadKey,
  title,
  url,
}: PostAppStreamEventOptions) => {
  const response = await request.post(url, { data: { body, name, thread_key: threadKey, title } });
  expect(response.status()).toBe(200);

  const event: AppStreamEventResponse = await response.json();
  return event;
};

interface PostAppStreamRawBodyOptions {
  body: string;
  contentType: string;
  request: APIRequestContext;
  url: string;
}

export const postAppStreamRawBody = async ({
  body,
  contentType,
  request,
  url,
}: PostAppStreamRawBodyOptions) => {
  const response = await request.post(url, {
    data: body,
    headers: { "content-type": contentType },
  });

  return response.status();
};
