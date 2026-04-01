import Root from "$lib/components/ui/pagination/pagination.svelte";
import Content from "$lib/components/ui/pagination/pagination-content.svelte";
import Ellipsis from "$lib/components/ui/pagination/pagination-ellipsis.svelte";
import Item from "$lib/components/ui/pagination/pagination-item.svelte";
import Link from "$lib/components/ui/pagination/pagination-link.svelte";
import NextButton from "$lib/components/ui/pagination/pagination-next-button.svelte";
import PrevButton from "$lib/components/ui/pagination/pagination-prev-button.svelte";

export {
  Content,
  Content as PaginationContent,
  Ellipsis,
  Ellipsis as PaginationEllipsis,
  Item,
  Item as PaginationItem,
  Link,
  Link as PaginationLink,
  NextButton,
  NextButton as PaginationNextButton,
  PrevButton,
  PrevButton as PaginationPrevButton,
  Root,
  //
  Root as Pagination,
};
