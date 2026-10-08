/// <reference types="jest" />

import { awaitAgentStreamOperation } from "./streamResult";

it("restores an editable turn when the SDK resolves a rejected rewrite and allows retry", async () => {
  const before = [
    { id: "assistant", role: "assistant", parts: [{ type: "text", text: "Old answer" }] },
  ];
  const chat = {
    messages: before,
    status: "ready",
    error: undefined as Error | undefined,
    clearError: jest.fn(() => {
      chat.status = "ready";
      chat.error = undefined;
    }),
  };
  const rewrite = jest.fn(() => {
    chat.messages = [
      { id: "assistant", role: "assistant", parts: [{ type: "text", text: "Partial answer" }] },
    ];
    if (rewrite.mock.calls.length === 1) {
      chat.status = "error";
      chat.error = new Error("Request rejected");
    }
    return Promise.resolve();
  });

  await expect(
    awaitAgentStreamOperation({
      chat: chat as never,
      messagesBefore: before as never,
      run: rewrite,
    }),
  ).rejects.toThrow("Request rejected");
  expect(chat.messages).toBe(before);
  expect(chat.clearError).toHaveBeenCalledTimes(1);

  await awaitAgentStreamOperation({
    chat: chat as never,
    messagesBefore: before as never,
    run: rewrite,
  });
  expect(rewrite).toHaveBeenCalledTimes(2);
  expect(chat.messages[0]?.parts[0]?.text).toBe("Partial answer");
});
