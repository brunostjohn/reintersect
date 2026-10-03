import type { GroupingInput, GroupingSkipReason } from "@reintersect/slack-export/grouping";
import type { NormalizedProposal } from "@reintersect/slack-export/proposal";
import type { Array, HashSet } from "effect";

export type WorkspaceChannelCount = 120 | 400 | 905 | 2000;

export type RevealMode = "none" | "export" | "sample";

export interface RevealOptions {
  readonly mode: RevealMode;
  readonly sweepPages: number;
  readonly probeBudget: number;
}

export interface GenerateWorkspaceOptions {
  readonly seed: number;
  readonly channelCount: WorkspaceChannelCount;
  readonly reveal?: RevealOptions;
}

export type GoldDisposition = "circle" | "fold" | "skip";

export type GoldChannelKind =
  | "general"
  | "company"
  | "departmentHome"
  | "department"
  | "teamHome"
  | "team"
  | "location"
  | "socialGeneral"
  | "socialTopic"
  | "standingProject"
  | "project"
  | "incident"
  | "appFeed"
  | "webhookFeed"
  | "humanAlerts"
  | "humanUpdates"
  | "dormant"
  | "slackConnect"
  | "legacy"
  | "ambiguous"
  | "empty";

export interface GoldActivity {
  readonly newestMessageAtMs: number | null;
  readonly oldestInWindowAtMs: number | null;
  readonly activeDaysInWindow: number;
  readonly recentMessageCount: number;
}

export interface GoldAuthorship {
  readonly botMessageCount: number;
  readonly humanAuthorCount: number;
  readonly botNames: ReadonlyArray<string>;
}

export interface GoldChannel {
  readonly kind: GoldChannelKind;
  readonly circle: string | null;
  readonly disposition: GoldDisposition;
  readonly skipReason: GroupingSkipReason | null;
  readonly important: boolean;
  readonly activity: GoldActivity;
  readonly authorship: GoldAuthorship;
}

export type GoldWorkspace = Readonly<Record<string, GoldChannel>>;

export interface SweepReport {
  readonly pages: number;
  readonly coveredSinceMs: number;
  readonly coveredDays: number;
  readonly exhausted: boolean;
  readonly reached: number;
  readonly probed: number;
}

export interface GeneratedWorkspace {
  readonly input: GroupingInput;
  readonly gold: GoldWorkspace;
  readonly workspaceName: string;
  readonly sweep: SweepReport | null;
}

export interface Prng {
  readonly float: () => number;
  readonly int: (min: number, max: number) => number;
  readonly chance: (probability: number) => boolean;
  readonly pick: <A>(items: Array.NonEmptyReadonlyArray<A>) => A;
  readonly shuffle: <A>(items: ReadonlyArray<A>) => ReadonlyArray<A>;
  readonly shuffleNonEmpty: <A>(
    items: Array.NonEmptyReadonlyArray<A>,
  ) => Array.NonEmptyReadonlyArray<A>;
  readonly sample: <A>(items: ReadonlyArray<A>, count: number) => ReadonlyArray<A>;
  readonly subset: <A>(items: ReadonlyArray<A>, share: number) => ReadonlyArray<A>;
  readonly weighted: <A>(items: Array.NonEmptyReadonlyArray<A>, weight: (item: A) => number) => A;
}

export interface TeamEntry {
  readonly slug: string;
  readonly stems: Array.NonEmptyReadonlyArray<string>;
  readonly topics: Array.NonEmptyReadonlyArray<string>;
  readonly weight: number;
}

export interface DepartmentEntry {
  readonly slug: string;
  readonly stems: Array.NonEmptyReadonlyArray<string>;
  readonly weight: number;
  readonly technical: boolean;
  readonly customerFacing: boolean;
  readonly teams: Array.NonEmptyReadonlyArray<TeamEntry>;
}

export interface OfficeEntry {
  readonly slug: string;
  readonly stems: Array.NonEmptyReadonlyArray<string>;
}

export interface GeneratedPerson {
  readonly slackUserId: string;
  readonly isBot: boolean;
  readonly isDeleted: boolean;
  readonly isGuest: boolean;
  readonly isManager: boolean;
  readonly teams: ReadonlyArray<string>;
  readonly office: string | null;
}

export interface ActiveTeam {
  readonly entry: TeamEntry;
  readonly department: DepartmentEntry;
  readonly circle: string;
  readonly pool: ReadonlyArray<string>;
  readonly guests: ReadonlyArray<string>;
  readonly managers: ReadonlyArray<string>;
}

export interface ActiveDepartment {
  readonly entry: DepartmentEntry;
  readonly teams: Array.NonEmptyReadonlyArray<ActiveTeam>;
  readonly pool: ReadonlyArray<string>;
  readonly managers: ReadonlyArray<string>;
}

export interface Organization {
  readonly companySlug: string;
  readonly workspaceName: string;
  readonly people: ReadonlyArray<GeneratedPerson>;
  readonly humans: ReadonlyArray<string>;
  readonly bots: ReadonlyArray<string>;
  readonly deleted: HashSet.HashSet<string>;
  readonly departments: ReadonlyArray<ActiveDepartment>;
  readonly teams: Array.NonEmptyReadonlyArray<ActiveTeam>;
  readonly offices: ReadonlyArray<OfficeEntry>;
  readonly officePools: Readonly<Record<string, ReadonlyArray<string>>>;
}

export interface GenerationContext {
  readonly prng: Prng;
  readonly org: Organization;
  readonly nowMs: number;
  readonly windowDays: number;
  readonly channelCount: WorkspaceChannelCount;
}

export interface RoleProfile {
  readonly templates: Array.NonEmptyReadonlyArray<string>;
  readonly share: number;
  readonly noise: number;
  readonly isPrivate: boolean;
  readonly purpose: string;
}

export type PosterProfile =
  | { readonly _tag: "people" }
  | { readonly _tag: "feed"; readonly apps: Array.NonEmptyReadonlyArray<string> }
  | { readonly _tag: "alerts"; readonly apps: Array.NonEmptyReadonlyArray<string> };

export interface FeedName {
  readonly template: string;
  readonly apps: Array.NonEmptyReadonlyArray<string>;
}

export interface ChannelSpec {
  readonly name: string;
  readonly kind: GoldChannelKind;
  readonly circle: string;
  readonly home: boolean;
  readonly members: ReadonlyArray<string>;
  readonly topic: string;
  readonly purpose: string;
  readonly isPrivate: boolean;
  readonly isArchived: boolean;
  readonly isGeneral: boolean;
  readonly activity: GoldActivity;
  readonly posters: PosterProfile;
}

export interface DetectionScore {
  readonly gold: number;
  readonly predicted: number;
  readonly truePositives: number;
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
}

export interface InactiveScore extends DetectionScore {
  readonly silentPredicted: number;
}

export interface PairwiseScore {
  readonly goldPairs: number;
  readonly predictedPairs: number;
  readonly truePositives: number;
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
}

export interface FoldScore extends DetectionScore {
  readonly targetChecked: number;
  readonly targetCorrect: number;
  readonly targetAccuracy: number;
}

export interface AccuracyScore {
  readonly gold: number;
  readonly correct: number;
  readonly accuracy: number;
}

export interface PlacementScore {
  readonly placeable: number;
  readonly placed: number;
  readonly coverage: number;
  readonly lostTo: Readonly<Record<string, number>>;
}

export interface FlagScore {
  readonly placed: number;
  readonly flagged: number;
  readonly evaluated: number;
  readonly wrong: number;
  readonly flaggedEvaluated: number;
  readonly flaggedWrong: number;
  readonly rate: number;
  readonly precision: number;
  readonly wrongUnflaggedRate: number;
}

export interface ScoredProposal extends NormalizedProposal {
  readonly reviewChannelIds: ReadonlyArray<string>;
}

export interface GroupingCoverage {
  readonly channels: number;
  readonly everyChannelOnce: boolean;
  readonly missing: number;
  readonly duplicated: number;
  readonly unknown: number;
  readonly groups: number;
  readonly goldCircles: number;
  readonly generalConsistent: boolean;
}

export interface GroupingScore {
  readonly workspaceName: string;
  readonly coverage: GroupingCoverage;
  readonly circleChannels: number;
  readonly pairwise: PairwiseScore;
  readonly ari: number;
  readonly placement: PlacementScore;
  readonly inactive: InactiveScore;
  readonly fold: FoldScore;
  readonly botFeed: DetectionScore;
  readonly archived: AccuracyScore;
  readonly flags: FlagScore;
}

export interface GroupingScoreSummary {
  readonly workspaces: number;
  readonly everyChannelOnceRate: number;
  readonly generalConsistentRate: number;
  readonly groups: number;
  readonly pairwisePrecision: number;
  readonly pairwiseRecall: number;
  readonly pairwiseF1: number;
  readonly ari: number;
  readonly placementCoverage: number;
  readonly inactivePrecision: number;
  readonly inactiveRecall: number;
  readonly foldPrecision: number;
  readonly foldRecall: number;
  readonly foldTargetAccuracy: number;
  readonly botFeedPrecision: number;
  readonly botFeedRecall: number;
  readonly archivedAccuracy: number;
  readonly flagRate: number;
  readonly flagPrecision: number;
  readonly wrongUnflaggedRate: number;
}
