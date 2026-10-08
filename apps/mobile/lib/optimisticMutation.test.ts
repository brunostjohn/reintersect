/// <reference types="jest" />

import type { MutatorResultDetails } from "@reintersect/database/zero";
import { captureException } from "@sentry/react-native";
import { observeMutation } from "./optimisticMutation";

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const success: MutatorResultDetails = { type: "success" };
const rejected = (message: string): MutatorResultDetails => ({
  error: { details: undefined, message, type: "app" },
  type: "error",
});

const mutation =
  (client: Promise<MutatorResultDetails>, server: Promise<MutatorResultDetails>) => () => ({
    client,
    server,
  });

const mockCapture = jest.mocked(captureException);

afterEach(() => mockCapture.mockClear());

it("confirms once both the client and the server accept the write", async () => {
  const outcome = observeMutation(mutation(Promise.resolve(success), Promise.resolve(success)));

  expect(await outcome.applied).toBe(true);
  expect(await outcome.confirmed).toBe(true);
  expect(mockCapture).not.toHaveBeenCalled();
});

it("reports a server rejection after the client applied the write", async () => {
  const outcome = observeMutation(
    mutation(Promise.resolve(success), Promise.resolve(rejected("server"))),
  );

  expect(await outcome.applied).toBe(true);
  expect(await outcome.confirmed).toBe(false);
  expect(mockCapture).toHaveBeenCalledTimes(1);
});

it("reports a client rejection once even when the server also rejects", async () => {
  const outcome = observeMutation(
    mutation(Promise.resolve(rejected("client")), Promise.resolve(rejected("server"))),
  );

  expect(await outcome.applied).toBe(false);
  expect(await outcome.confirmed).toBe(false);
  expect(mockCapture).toHaveBeenCalledTimes(1);
});

it("fails both phases when the mutation throws before it is queued", async () => {
  const outcome = observeMutation(() => {
    throw new Error("closed");
  });

  expect(await outcome.applied).toBe(false);
  expect(await outcome.confirmed).toBe(false);
  expect(mockCapture).toHaveBeenCalledTimes(1);
});
