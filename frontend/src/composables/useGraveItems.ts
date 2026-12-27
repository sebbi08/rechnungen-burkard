import { queryOptions, useQueries } from "@tanstack/vue-query";
import { computed, type ComputedRef, type Ref } from "vue";
import type { InvoiceItem } from "@/api/generated";
import { odata } from "@/api/odata";

/** The item, if at least one grave links it -- a deleted grave too, as the
 *  item dialog counts it -- or null. One link is enough to tell, so this asks
 *  for one, whatever number of graves use the item. */
async function graveLinkedItem(itemId: number): Promise<InvoiceItem | null> {
  const response = await odata
    .GraveItems()
    .query((b, q) => {
      b.filter(q.ItemId.eq(itemId))
        .select("Id")
        .expanding("Item", (e) => e)
        .top(1);
    })
    .execute();
  return response.data.value[0]?.Item ?? null;
}

/** Whether graves use an item, as a query. Every write invalidates all queries
 *  (main.ts), so the answer can stand until one does. */
export function graveLinkedItemQuery(itemId: number) {
  return queryOptions({
    queryKey: ["items", "graveLinked", itemId],
    queryFn: () => graveLinkedItem(itemId),
    staleTime: Infinity,
  });
}

/**
 * The items among `itemIds` that graves use, by id: on an ordinary invoice
 * they suggest a grave was meant instead. Each item is asked about once and
 * cached, so picking a line again costs nothing.
 */
export function useGraveItems(
  itemIds: Ref<readonly number[]>,
): ComputedRef<ReadonlyMap<number, InvoiceItem>> {
  const answers = useQueries({
    queries: computed(() => itemIds.value.map((id) => graveLinkedItemQuery(id))),
  });
  return computed(() => {
    const linked = new Map<number, InvoiceItem>();
    for (const answer of answers.value) {
      if (answer.data) {
        linked.set(answer.data.Id, answer.data);
      }
    }
    return linked;
  });
}
