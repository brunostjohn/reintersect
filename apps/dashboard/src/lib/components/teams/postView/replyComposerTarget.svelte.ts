import type { AddressedExternalReferenceTarget } from "@reintersect/effect/schema";
import type { MentionId } from "@reintersect/tiptap/isomorphic";
import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import {
  ExternalReferenceAttrsSchema,
  MentionAttrsSchema,
  makeExternalReferenceNode,
  makeMentionNode,
  webReferenceDisplayUrl,
} from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import { getContext, setContext } from "svelte";

const REPLY_COMPOSER_TARGET_CTX_KEY = "replyComposerTarget";
const INSERTED_TITLE_LIMIT = 1024;

export interface ReplyComposerRegistration {
  readonly controller: TiptapController;
  readonly element: HTMLElement;
}

export interface ReplyComposerInsertOptions {
  readonly title: string | null;
}

export type ReplyComposerMention =
  | {
      readonly itemType: "post";
      readonly id: string;
      readonly text: string;
      readonly emoji: string | null;
      readonly contextLabel: string | null;
    }
  | {
      readonly itemType: "agentConversation";
      readonly id: string;
      readonly text: string;
      readonly contextLabel: string | null;
    };

const mentionNodeOf = (mention: ReplyComposerMention, id: MentionId, text: string) =>
  mention.itemType === "post"
    ? makeMentionNode({
        itemType: "post",
        id,
        text,
        emoji: mention.emoji,
        contextLabel: mention.contextLabel,
      })
    : makeMentionNode({
        itemType: "agentConversation",
        id,
        text,
        contextLabel: mention.contextLabel,
      });

class ReplyComposerTarget {
  #composer = $state.raw<ReplyComposerRegistration | null>(null);

  get available() {
    return this.#composer?.controller.isAttached ?? false;
  }

  register(composer: ReplyComposerRegistration) {
    this.#composer = composer;

    return () => {
      if (this.#composer === composer) this.#composer = null;
    };
  }

  insertExternalReference(
    target: AddressedExternalReferenceTarget,
    { title }: ReplyComposerInsertOptions,
  ) {
    const composer = this.#composer;
    if (composer === null) return false;

    const storedTitle =
      target.provider === "integration" ? webReferenceDisplayUrl(target.url) : title;

    return Option.match(
      Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
        provider: target.provider,
        identifier: target.identifier,
        url: target.url,
        title: storedTitle === null ? null : storedTitle.slice(0, INSERTED_TITLE_LIMIT),
      }),
      {
        onNone: () => false,
        onSome: (attrs) => this.#insert(composer, makeExternalReferenceNode(attrs)),
      },
    );
  }

  insertMention(mention: ReplyComposerMention) {
    const composer = this.#composer;
    const text = mention.text.trim().slice(0, INSERTED_TITLE_LIMIT);
    if (composer === null || text === "") return false;

    return Option.match(
      Schema.decodeUnknownOption(MentionAttrsSchema)({
        itemType: mention.itemType,
        id: mention.id,
        text,
      }),
      {
        onNone: () => false,
        onSome: (attrs) => this.#insert(composer, mentionNodeOf(mention, attrs.id, text)),
      },
    );
  }

  #insert({ controller, element }: ReplyComposerRegistration, node: JSONContent) {
    if (!controller.isAttached) return false;

    const inserted = controller.editor
      .chain()
      .focus()
      .insertContent([node, { type: "text", text: " " }])
      .run();
    if (!inserted) return false;

    element.scrollIntoView({ block: "nearest" });

    return true;
  }
}

export type ReplyComposerTargetModel = ReplyComposerTarget;

export const provideReplyComposerTarget = () =>
  setContext(REPLY_COMPOSER_TARGET_CTX_KEY, new ReplyComposerTarget());

export const useReplyComposerTarget = () =>
  getContext<ReplyComposerTarget | undefined>(REPLY_COMPOSER_TARGET_CTX_KEY);
