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
        <div className={styles.artwork} aria-hidden="true">
          <span className={styles.orbit} />
          <Image
            src="/images/bowls/pork-top.webp"
            alt=""
            width={360}
            height={360}
            sizes="(max-width: 359px) 148px, (max-width: 767px) 164px, 340px"
            className={styles.bowl}
          />
        </div>
        <Image
          src="/images/logos/ddukson-gukbap.png"
          alt="뚝손국밥"
          width={124}
          height={50}
          sizes="124px"
          className={styles.logo}
        />
        <div className={styles.heroCopy}>
          <h2 id="store-opening-notice-title" className={styles.title}>전국 가맹점 <span>현황</span></h2>
          <p className={styles.tagline}>한 그릇을 제대로.</p>
        </div>
      </header>

      <div className={styles.summary}>
        <span className={styles.summaryRegions}>
          전국 <strong>{groups.length}</strong>개 지역
        </span>
        <span className={styles.summaryTotal}>가맹점 <strong>{stores.length}</strong><span>곳</span></span>
      </div>

      <div className={styles.directory}>
        <div className={styles.directoryHeading}>
          <div>
            <h3>지역별 매장 안내</h3>
            <p className={styles.description}>{description}</p>
          </div>
          <span className={styles.scrollHint} aria-label="아래로 내려 전체 가맹점을 확인하세요">전체 목록 <span aria-hidden="true">↓</span></span>
        </div>
        <ul className={styles.stores} aria-label="전국 가맹점 목록">
          {stores.map((store, index) => (
            <li key={store.id} className={styles.store}>
              <div className={styles.storeBody}>
                <div className={styles.storeMeta}>
                  <span className={styles.storeRegion}>{store.region}</span>
                  <span className={styles.storeNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                </div>
                <span className={styles.storeName}>{store.name}</span>
              </div>
              <div className={styles.storeSignature} aria-hidden="true">
                <Image src="/images/logos/ddukson-gukbap.png" alt="" width={54} height={22} sizes="54px" />
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.closingLine}>뜨끈한 한 그릇이 생각날 때,<br />가까운 뚝손국밥에서 만나요.</p>
      </div>
    </div>
  );
}
