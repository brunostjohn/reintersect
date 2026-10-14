import { expect } from "@playwright/test";
import { awaitServerMutations, fillEditor, shortId } from "$e2e/fixtures";
import {
  chatComposer,
  chatMessageId,
  composerSendButton,
  composerTextbox,
  openCircleChat,
  streamMessage,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { getMessageReferenceShares, seedWebLink } from "$e2e/fixtures/circleChatSources";
import { circleChatShell } from "$e2e/fixtures/circleSurface";
import {
  pasteIntoComposer,
  pasteMenuRow,
  referenceChips,
  referencePasteMenu,
  stubWebResolve,
} from "$e2e/support/references";

const BIND_TIMEOUT_MS = 30_000;

test.describe("Pasting a link into the circle chat", () => {
  test("a link pasted as a chip is sent as a reference and bound to the message", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const text = `Competitor pricing for Friday ${shortId()}`;
    const link = await seedWebLink({
      organizationId: workspaceActors.workspace.id,
      title: `Competitor pricing teardown ${shortId()}`,
      url: `https://example.com/competitor-pricing-${shortId()}`,
    });

    try {
      await stubWebResolve(adminPage, [link.details]);
      await openCircleChat({ page: adminPage, circle: chatCircle });

      const composer = chatComposer(adminPage);
      const textbox = composerTextbox(composer);

      await fillEditor({ locator: composer, text });
      await textbox.press("Space");
      await pasteIntoComposer(textbox, link.details.url);
      await expect(pasteMenuRow(adminPage, "chip")).toHaveAttribute("data-highlighted", "");

      await pasteMenuRow(adminPage, "chip").click();
      await expect(referencePasteMenu(adminPage)).toBeHidden();
      await expect(referenceChips(textbox)).toHaveCount(1);

      const send = composerSendButton(composer);
      await expect(send).toBeEnabled();
      await send.click();

      const message = streamMessage(adminPage, text);
      await expect(message).toBeVisible();
      await expect(referenceChips(message)).toContainText(link.details.title, {
        timeout: BIND_TIMEOUT_MS,
      });
      await expect(referenceChips(textbox)).toHaveCount(0);

      const messageId = await chatMessageId(message);
      await awaitServerMutations(adminPage);
      await expect
        .poll(() => getMessageReferenceShares(messageId), {
          message: "the sent chip is bound to the message as a chip reference",
          timeout: BIND_TIMEOUT_MS,
        })
        .toEqual([
          { externalRef: link.externalRef, form: "chip", provider: "Web", teamId: chatCircle.id },
        ]);

      await adminPage.reload({ waitUntil: "load" });
      await expect(circleChatShell(adminPage, "chat")).toBeVisible({ timeout: 30_000 });
      await expect(referenceChips(streamMessage(adminPage, text))).toContainText(
        link.details.title,
        { timeout: 30_000 },
      );
    } finally {
      await link.cleanup();
    }
  });
});
