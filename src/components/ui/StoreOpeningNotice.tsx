import Image from "next/image";
import styles from "./StoreOpeningNotice.module.css";

export type StoreNoticeGroup = {
  region: string;
  stores: { id: string; name: string; note?: string }[];
};

export function StoreOpeningNotice({
  groups,
  description,
}: {
  groups: StoreNoticeGroup[];
  description: string;
}) {
  const stores = groups.flatMap((group) => group.stores.map((store) => ({ ...store, region: group.region })))
    .sort((a, b) => a.id.localeCompare(b.id, "ko", { numeric: true }));

  return (
    <div className={styles.notice}>
      <header className={styles.header}>
        <Image
          src="/images/bowls/pork-top.webp"
          alt=""
          width={360}
          height={360}
          sizes="(max-width: 359px) 100px, (max-width: 767px) 112px, 180px"
          className={styles.bowl}
        />
        <h2 id="store-opening-notice-title" className={`display-font ${styles.title}`}>전국 가맹점 현황</h2>
      </header>

      <div className={styles.directory}>
        <div className={styles.directoryHeading}>
          <div>
            <h3>지역별 매장 안내</h3>
            <p className={styles.description}>{description}</p>
          </div>
          <span className={styles.summaryTotal}>가맹점 <strong>{stores.length}</strong>곳</span>
        </div>
        <ul className={styles.stores} aria-label="전국 가맹점 목록">
          {stores.map((store) => (
            <li key={store.id} className={styles.store}>
              <div className={styles.storeBody}>
                <span className={styles.storeLabel}>
                  <span className={styles.storeRegion}>{store.region}</span>{" "}
                  <span className={styles.storeName}>{store.name}</span>
                </span>
              </div>
              <div className={styles.storeSignature} aria-hidden="true">
                <Image src="/images/logos/ddukson-gukbap.png" alt="" width={80} height={32} sizes="(max-width: 767px) 34px, 42px" />
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.closingLine}>뜨끈한 한 그릇이 생각날 때,<br />가까운 뚝손국밥에서 만나요.</p>
      </div>
    </div>
  );
}
