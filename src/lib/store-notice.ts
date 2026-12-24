import type { Store } from "@/types/stores";

export type StoreNotice = Pick<Store, "id" | "name">;

/** Present the same public directory as the map, without addresses or private contact data. */
export function getStoreNotices(stores: Store[]): StoreNotice[] {
  return stores
    .filter((store) => store.status === "OPEN" && store.address.trim())
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.id.localeCompare(b.id, "ko", { numeric: true }));
}
