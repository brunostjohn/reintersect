import { RangeCalendar as RangeCalendarPrimitive } from "bits-ui";
import Root from "#lib/components/ui/range-calendar/range-calendar.svelte";
import Cell from "#lib/components/ui/range-calendar/range-calendar-cell.svelte";
import Day from "#lib/components/ui/range-calendar/range-calendar-day.svelte";
import Grid from "#lib/components/ui/range-calendar/range-calendar-grid.svelte";
import GridRow from "#lib/components/ui/range-calendar/range-calendar-grid-row.svelte";
import HeadCell from "#lib/components/ui/range-calendar/range-calendar-head-cell.svelte";
import Header from "#lib/components/ui/range-calendar/range-calendar-header.svelte";
import Heading from "#lib/components/ui/range-calendar/range-calendar-heading.svelte";
import Months from "#lib/components/ui/range-calendar/range-calendar-months.svelte";
import NextButton from "#lib/components/ui/range-calendar/range-calendar-next-button.svelte";
import PrevButton from "#lib/components/ui/range-calendar/range-calendar-prev-button.svelte";

const { GridHead, GridBody } = RangeCalendarPrimitive;

export {
  Cell,
  Day,
  Grid,
  GridBody,
  GridHead,
  GridRow,
  HeadCell,
  Header,
  Heading,
  Months,
  NextButton,
  PrevButton,
  //
  Root as RangeCalendar,
};
