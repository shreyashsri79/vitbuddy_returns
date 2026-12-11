import type { CartLine, Vendor } from "../data/types";
import { cartTotal } from "./domain";

// A local shopping list can contain several outlets; it is never an API order.
export function groupFoodCart(lines: CartLine[], vendors: Vendor[]) {
  const grouped = new Map<string, CartLine[]>();
  for (const line of lines) {
    const items = grouped.get(line.vendor_id) ?? [];
    items.push(line);
    grouped.set(line.vendor_id, items);
  }
  return [...grouped]
    .map(([vendor_id, items]) => ({
      vendor_id,
      vendor: vendors.find((vendor) => vendor.id === vendor_id),
      items,
      subtotal_paise: cartTotal(items),
    }))
    .sort((a, b) =>
      (a.vendor?.name ?? a.vendor_id).localeCompare(
        b.vendor?.name ?? b.vendor_id,
        "en",
      ),
    );
}
