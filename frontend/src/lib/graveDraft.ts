import type { Recipient } from "@/api/generated";
import type { DraftLine } from "./lines";

/** What an ordinary invoice's draft hands to a new grave when a grave was
 *  meant instead: its recipient and its lines. A grave's prices are net, so a
 *  price entered VAT-included is left behind and the item's default stands in. */
export interface GraveDraft {
  recipient: Recipient | null;
  lines: { itemId: number; count: number | null; unitPrice: number | null }[];
}

export function toGraveDraft(recipient: Recipient | null, lines: DraftLine[]): GraveDraft {
  return {
    recipient,
    lines: lines.flatMap((line) =>
      line.itemId == null
        ? []
        : [
            {
              itemId: line.itemId,
              count: line.count,
              unitPrice: line.priceIncludesVat ? null : line.unitPrice,
            },
          ],
    ),
  };
}
