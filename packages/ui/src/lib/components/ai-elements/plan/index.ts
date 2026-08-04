import Plan from "#lib/components/ai-elements/plan/Plan.svelte";
import PlanHeader from "#lib/components/ai-elements/plan/PlanHeader.svelte";
import PlanTitle from "#lib/components/ai-elements/plan/PlanTitle.svelte";
import PlanDescription from "#lib/components/ai-elements/plan/PlanDescription.svelte";
import PlanAction from "#lib/components/ai-elements/plan/PlanAction.svelte";
import PlanContent from "#lib/components/ai-elements/plan/PlanContent.svelte";
import PlanFooter from "#lib/components/ai-elements/plan/PlanFooter.svelte";
import PlanTrigger from "#lib/components/ai-elements/plan/PlanTrigger.svelte";

export type {
  PlanProps,
  PlanHeaderProps,
  PlanTitleProps,
  PlanDescriptionProps,
  PlanActionProps,
  PlanContentProps,
  PlanFooterProps,
  PlanTriggerProps,
} from "#lib/components/ai-elements/plan/types.js";

export {
  Plan,
  PlanHeader,
  PlanTitle,
  PlanDescription,
  PlanAction,
  PlanContent,
  PlanFooter,
  PlanTrigger,
  //
  Plan as Root,
  PlanTrigger as Trigger,
  PlanContent as Content,
  PlanHeader as Header,
  PlanTitle as Title,
  PlanDescription as Description,
  PlanAction as Action,
  PlanFooter as Footer,
};
