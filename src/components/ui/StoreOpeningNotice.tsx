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
  const storeCount = groups.reduce((total, group) => total + group.stores.length, 0);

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
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          전국 <strong>{groups.length}</strong>개 지역
        </span>
        <span className={styles.summaryTotal}>가맹점 <strong>{storeCount}</strong><span>곳</span></span>
      </div>

      <div className={styles.directory}>
        <div className={styles.directoryHeading}>
          <div>
            <h3>지역별 가맹점</h3>
            <p className={styles.description}>{description}</p>
          </div>
          <span className={styles.scrollHint} aria-label="아래로 내려 전체 가맹점을 확인하세요">전체 목록 <span aria-hidden="true">↓</span></span>
        </div>
        <dl className={styles.groups}>
          {groups.map((group) => (
            <div key={group.region} className={styles.regionRow}>
              <dt className={styles.region}>
                <span className={styles.regionName}>
                  <svg viewBox="0 0 16 20" fill="none" aria-hidden="true">
                    <path d="M14 7c0 4-6 11-6 11S2 11 2 7a6 6 0 1 1 12 0Z" stroke="currentColor" strokeWidth="1.3" />
                    <circle cx="8" cy="7" r="2" fill="currentColor" />
                  </svg>
                  {group.region}
                </span>
                <span className={styles.regionCount}>{group.stores.length}곳</span>
              </dt>
              <dd className={styles.regionStores}>
                <ul className={styles.stores} aria-label={`${group.region} 가맹점`}>
                  {group.stores.map((store) => (
                    <li key={store.id} className={styles.store}>
                      <span>{store.name}</span>
                      {store.note && <span className={styles.storeNote}>{store.note}</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.closingLine}>뜨끈한 한 그릇이 생각날 때,<br />가까운 뚝손국밥에서 만나요.</p>
      </div>
    </div>
  );
}
