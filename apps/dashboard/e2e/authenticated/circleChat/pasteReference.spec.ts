import { expect } from "@playwright/test";
import { getChatMessagePermalink } from "@reintersect/effect/schema";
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
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import { getMessageReferenceShares, seedWebLink } from "$e2e/fixtures/circleChatSources";
import { circleChatShell } from "$e2e/fixtures/circleSurface";
import {
  pasteIntoComposer,
  pasteMenuRow,
  referenceBlocks,
  referenceChips,
  referencePasteMenu,
  stubWebResolve,
} from "$e2e/support/references";

const BIND_TIMEOUT_MS = 30_000;

test.describe("Pasting a link into the circle chat", () => {
  for (const display of ["link", "chip", "block"] as const) {
    test(`a chat message permalink can be pasted as a ${display}`, async ({
      adminPage,
      chatCircle,
      workspaceActors,
    }) => {
      const [source] = await createChatMessages({
        circle: chatCircle,
        messages: [
          { authorMemberId: workspaceActors.admin.memberId, text: `Source message ${shortId()}` },
        ],
      });

      if (source === undefined) throw new Error("Expected a source chat message");

      await openCircleChat({ page: adminPage, circle: chatCircle });

      const composer = chatComposer(adminPage);
      const textbox = composerTextbox(composer);
      const text = `Referencing the source as ${display} ${shortId()}`;
      const url = getChatMessagePermalink({
        origin: new URL(adminPage.url()).origin,
        teamSlug: chatCircle.slug,
        messageId: source.id,
      });

      await fillEditor({ locator: composer, text });
      await textbox.press("Space");
      await pasteIntoComposer(textbox, url);

      for (const option of ["link", "chip", "block"] as const) {
        await expect(pasteMenuRow(adminPage, option)).toBeVisible();
      }

      await pasteMenuRow(adminPage, display).click();
      await expect(referencePasteMenu(adminPage)).toBeHidden();

      if (display === "link") {
        await expect(textbox.getByRole("link", { name: url })).toHaveAttribute("href", url);
      } else {
        const reference = { chip: referenceChips, block: referenceBlocks }[display](textbox);
        await expect(reference).toHaveCount(1);
        await expect(reference).toContainText(source.text);
      }

      await composerSendButton(composer).click();

      const sent = streamMessage(adminPage, text);
      await expect(sent).toBeVisible();
      await expect(sent.locator(`a[href$="#chat-${source.id}"]`).first()).toBeVisible();
      await awaitServerMutations(adminPage);

      if (display !== "link") {
        const messageId = await chatMessageId(sent);
        await expect
          .poll(() => getMessageReferenceShares(messageId), { timeout: BIND_TIMEOUT_MS })
          .toEqual([
            {
              externalRef: `reintersect:message:${source.id}`,
              form: display,
              provider: "Reintersect",
              teamId: chatCircle.id,
            },
          ]);
      }

      await adminPage.reload({ waitUntil: "load" });
      await expect(
        streamMessage(adminPage, text).locator(`a[href$="#chat-${source.id}"]`).first(),
      ).toBeVisible();
    });
  }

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
