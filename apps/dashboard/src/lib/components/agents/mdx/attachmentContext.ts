import type { MessageAttachment } from "$lib/components/agents/model";
import { getContext, setContext } from "svelte";

const ATTACHMENT_CONTEXT_KEY = Symbol("agent-mdx-attachments");

export type AttachmentLookup = () => readonly MessageAttachment[];

export const setAttachmentContext = (attachments: AttachmentLookup) =>
  setContext(ATTACHMENT_CONTEXT_KEY, attachments);

export const getAttachmentContext = () =>
  getContext<AttachmentLookup | undefined>(ATTACHMENT_CONTEXT_KEY);
