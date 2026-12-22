import type { Store } from "@/types/stores";
import type { StoreNoticeGroup } from "@/components/ui/StoreOpeningNotice";

const regionLabels: Record<string, string> = {
  서울특별시: "서울", 부산광역시: "부산", 대구광역시: "대구", 인천광역시: "인천",
  광주광역시: "광주", 대전광역시: "대전", 울산광역시: "울산", 세종특별자치시: "세종",
  경기도: "경기", 강원도: "강원", 강원특별자치도: "강원",
  충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전북특별자치도: "전북",
  전라남도: "전남", 경상북도: "경북", 경상남도: "경남", 제주도: "제주", 제주특별자치도: "제주",
};
const regionOrder = ["서울", "경기", "인천", "강원", "충북", "충남", "대전", "세종", "전북", "광주", "전남", "경북", "대구", "경남", "부산", "울산", "제주"];

/** Present the same public directory as the map, without addresses or private contact data. */
export function groupStoreNotices(stores: Store[]): StoreNoticeGroup[] {
  const groups = new Map<string, StoreNoticeGroup>();
  for (const store of stores) {
    if (store.status !== "OPEN" || !store.address.trim()) continue;
    const region = store.region === "전남광주통합특별시"
      ? (/^전남광주통합특별시\s+(?:광주|(?:동|서|남|북|광산)구)(?:\s|$)/u.test(store.address)
        ? "광주"
        : /^전남광주통합특별시\s+(?:목포|광양|여수|나주|순천)시\s/u.test(store.address) ? "전남" : "광주·전남")
      : regionLabels[store.region] ?? store.region;
    const group = groups.get(region) ?? { region, stores: [] };
    group.stores.push({ id: store.id, name: store.name });
    groups.set(region, group);
  }
  return [...groups.values()].sort((a, b) => {
    const first = regionOrder.indexOf(a.region);
    const second = regionOrder.indexOf(b.region);
    return (first < 0 ? regionOrder.length : first) - (second < 0 ? regionOrder.length : second)
      || a.region.localeCompare(b.region, "ko");
  });
}
