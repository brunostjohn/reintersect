import type {
  CircleId,
  ConversationId,
  PersonId,
  ReferenceId,
  StoryBoardCard,
  StoryCall,
  StoryCallFollowUp,
  StoryCallItem,
  StoryCallLine,
  StoryCallTopic,
  StoryConversation,
  StoryMessage,
  StoryNudge,
  StoryPhase,
  StoryWhy,
} from "$lib/story/types";

export type ReplicaLens = "chat" | "board";

export type RunStatus = "starting" | "reading" | "done";

export interface RunDisplay {
  status: RunStatus;
  elapsed: string;
  beam: number;
  age?: string;
}

export interface ReactionDisplay {
  emoji: string;
  count: number;
  progress: number;
  reacted?: boolean;
}

export interface TextStream {
  elapsedMs: number;
  durationMs: number;
}

export interface MessageDisplay {
  progress: number;
  grouped: boolean;
  tag: {
    progress: number;
    phase: StoryPhase;
    from?: StoryPhase;
    phaseProgress?: number;
    hover?: number;
  } | null;
  flash: number;
  reactions: readonly ReactionDisplay[];
  hint: { progress: number; highlight: number } | null;
  run: RunDisplay | null;
  attachment: { ready: boolean } | null;
  pullRequest: { progress: number } | null;
  referenceHover?: { reference: ReferenceId; progress: number } | null;
}

export type ChatEntry =
  | { kind: "day"; id: string; label: string; progress: number }
  | { kind: "message"; id: string; message: StoryMessage; display: MessageDisplay }
  | { kind: "call"; id: string; display: CallCardDisplay };

export interface FocusDisplay {
  mode: "preview" | "focus";
  messageIds: readonly string[];
  progress: number;
}

export interface CatchUpDisplay {
  progress: number;
  pressed: "waitingOnYou" | null;
}

export interface NudgeDisplay {
  nudge: StoryNudge;
  progress: number;
  exit?: number;
  open?: number;
  phase: "offer" | "writing";
  writingProgress?: number;
}

export interface ComposerDisplay {
  placeholder: string;
  text: string;
  sendPress: number;
}

export interface WhyDisplay {
  why: StoryWhy;
  progress: number;
}

export interface BoardCardDisplay {
  card: StoryBoardCard;
  progress: number;
}

export interface AgentChatReveal {
  opening: TextStream;
  activities: readonly number[];
  teammates: readonly number[];
  reaction: number;
  result: number;
}

export interface PaneDisplay {
  conversation: StoryConversation;
  phase: StoryPhase;
  progress: number;
  decision: { progress: number; expanded: number; provenance: number; highlight?: number } | null;
}

export interface ShellDisplay {
  circle: CircleId;
  lens: ReplicaLens;
  lensProgress: number;
  unread?: Partial<Record<CircleId, number>>;
  viewer?: PersonId;
  waitingOnYou?: number;
  paneProgress?: number;
}

export interface ViewerHandoff {
  from: PersonId;
  progress: number;
}

export interface ChatViewProps {
  entries: readonly ChatEntry[];
  focus?: FocusDisplay | null;
  catchUp?: CatchUpDisplay | null;
  nudge?: NudgeDisplay | null;
  why?: WhyDisplay | null;
  composer: ComposerDisplay;
  compact: boolean;
  elapsedMs: number;
  viewer?: PersonId;
  handoff?: ViewerHandoff | null;
}

export type BoardColumnPhase = Exclude<StoryPhase, "quiet">;

export interface BoardProps {
  cards: readonly BoardCardDisplay[];
  compact: boolean;
  viewer?: PersonId;
  scroll?: number;
}

export type DisplayOption = "list" | "table" | "board";

export type ConversationsDisplay = Exclude<DisplayOption, "list">;

export interface DisplayMenuDisplay {
  progress: number;
  highlighted: DisplayOption | null;
}

export interface ConversationsPageProps extends BoardProps {
  display?: ConversationsDisplay;
  menu?: DisplayMenuDisplay | null;
}

export type FocusConversation = ConversationId | null;

export interface CallTileDisplay {
  person: PersonId;
  speaking: number;
  muted: boolean;
}

export interface CallDoItDisplay {
  started: number;
  spinMs: number;
  startedBy: PersonId;
}

export interface CallFollowUpDisplay {
  followUp: StoryCallFollowUp;
  progress: number;
  leave: number;
}

export interface CallStageDisplay {
  call: StoryCall;
  tiles: readonly CallTileDisplay[];
  echo: { progress: number; leave: number } | null;
  request: ({ progress: number; leave: number; yielded: number } & CallDoItDisplay) | null;
  followUps: readonly CallFollowUpDisplay[];
  caption: { line: StoryCallLine; progress: number; emerge?: number } | null;
  elapsed: string;
}

export interface CallItemDisplay {
  item: StoryCallItem;
  progress: number;
  at?: string;
  doIt?: CallDoItDisplay;
}

export interface CallPanelDisplay {
  items: readonly CallItemDisplay[];
  progress: number;
}

export interface CallRoomProps {
  stage: CallStageDisplay;
  panel: CallPanelDisplay | null;
  compact: boolean;
  elapsedMs: number;
}

export interface CallTopicDisplay {
  topic: StoryCallTopic;
  progress: number;
  phaseProgress: number;
  from?: StoryPhase;
}

export interface CallCardDisplay {
  call: StoryCall;
  progress: number;
  ended: number;
  topics: readonly CallTopicDisplay[];
}
