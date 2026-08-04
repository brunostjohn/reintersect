import Root from "#lib/components/ai-elements/prompt-input/core/Root.svelte";
import Provider from "#lib/components/ai-elements/prompt-input/core/Provider.svelte";
import Header from "#lib/components/ai-elements/prompt-input/layout/Header.svelte";
import Body from "#lib/components/ai-elements/prompt-input/layout/Body.svelte";
import Toolbar from "#lib/components/ai-elements/prompt-input/layout/Toolbar.svelte";
import Tools from "#lib/components/ai-elements/prompt-input/layout/Tools.svelte";
import Button from "#lib/components/ai-elements/prompt-input/controls/Button.svelte";
import Textarea from "#lib/components/ai-elements/prompt-input/controls/Textarea.svelte";
import Submit from "#lib/components/ai-elements/prompt-input/controls/Submit.svelte";
import Attachment from "#lib/components/ai-elements/prompt-input/attachments/Attachment.svelte";
import AttachmentImagePreview from "#lib/components/ai-elements/prompt-input/attachments/AttachmentImagePreview.svelte";
import Attachments from "#lib/components/ai-elements/prompt-input/attachments/Attachments.svelte";
import ActionMenu from "#lib/components/ai-elements/prompt-input/action-menu/ActionMenu.svelte";
import ActionMenuTrigger from "#lib/components/ai-elements/prompt-input/action-menu/ActionMenuTrigger.svelte";
import ActionMenuContent from "#lib/components/ai-elements/prompt-input/action-menu/ActionMenuContent.svelte";
import ActionMenuItem from "#lib/components/ai-elements/prompt-input/action-menu/ActionMenuItem.svelte";
import ActionAddAttachments from "#lib/components/ai-elements/prompt-input/action-menu/ActionAddAttachments.svelte";

export {
  Root,
  Provider,
  Header,
  Body,
  Toolbar,
  Tools,
  Button,
  Textarea,
  Submit,
  Attachment,
  AttachmentImagePreview,
  Attachments,
  ActionMenu,
  ActionMenuTrigger,
  ActionMenuContent,
  ActionMenuItem,
  ActionAddAttachments,
  //
  Root as PromptInput,
  Provider as PromptInputProvider,
  Header as PromptInputHeader,
  Body as PromptInputBody,
  Toolbar as PromptInputToolbar,
  Tools as PromptInputTools,
  Button as PromptInputButton,
  Textarea as PromptInputTextarea,
  Submit as PromptInputSubmit,
  Attachment as PromptInputAttachment,
  AttachmentImagePreview as PromptInputAttachmentImagePreview,
  Attachments as PromptInputAttachments,
  ActionMenu as PromptInputActionMenu,
  ActionMenuTrigger as PromptInputActionMenuTrigger,
  ActionMenuContent as PromptInputActionMenuContent,
  ActionMenuItem as PromptInputActionMenuItem,
  ActionAddAttachments as PromptInputActionAddAttachments,
};

export {
  AttachmentsContext,
  getAttachmentsContext,
  setAttachmentsContext,
} from "#lib/components/ai-elements/prompt-input/context/attachments.svelte.js";

export {
  Controller,
  TextController,
  Controller as PromptInputController,
  TextController as TextInputController,
  getPromptInputProvider,
  usePromptInput,
  setPromptInputProvider,
} from "#lib/components/ai-elements/prompt-input/context/provider.svelte.js";

export type {
  PromptInputAttachment as PromptInputAttachmentData,
  PromptInputUploadStatus,
  FileWithId,
  Message,
  Message as PromptInputMessage,
  ChatStatus,
} from "#lib/components/ai-elements/prompt-input/context/types.js";

export type { FileUIPart } from "ai";
