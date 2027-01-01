import { Fragment, ReactNode } from "react";

interface DataSourceNoteProps {
  /** Open-Meteo から取得できず、推定値を表示しているとき */
  isFallback: boolean;
  /** 波浪だけ取得できず、波の値が既定値のとき */
  isWaveEstimated: boolean;
  /** 潮位の出典も載せる */
  showTide?: boolean;
  /** 海水温が推定値であることも載せる */
  showSeaTemp?: boolean;
  /** 潮回り・月齢の出典も載せる */
  showMoon?: boolean;
  /** Open-Meteo から取っている項目の呼び方 */
  weatherLabel?: string;
  className?: string;
}

/** 出典を「 / 」区切りで右寄せに並べる */
export function SourceNoteLine({ items, className = "mt-3" }: { items: ReactNode[]; className?: string }) {
  return (
    <p className={`${className} text-right text-[10px] leading-relaxed text-slate-400 dark:text-slate-500`}>
      {items.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="mx-1">/</span>}
          <span className="whitespace-nowrap">{item}</span>
        </Fragment>
      ))}
    </p>
  );
}

const OPEN_METEO = (
  <a
    href="https://open-meteo.com/"
    target="_blank"
    rel="noopener noreferrer"
    className="hover:text-ocean-500 hover:underline"
  >
    Open-Meteo
  </a>
);

/** カード右下に小さく出す、データの取得元の表記 */
export default function DataSourceNote({
  isFallback,
  isWaveEstimated,
  showTide = false,
  showSeaTemp = false,
  showMoon = false,
  weatherLabel = "気象・波浪",
  className = "mt-3",
}: DataSourceNoteProps) {
  const items: ReactNode[] = [];

  if (isFallback) {
    items.push(`${weatherLabel}: 取得できないため推定値を表示中`);
  } else if (isWaveEstimated) {
    items.push(<>気象: {OPEN_METEO} (CC BY 4.0)</>, "波浪: 取得できないため推定値");
  } else {
    items.push(<>{weatherLabel}: {OPEN_METEO} (CC BY 4.0)</>);
  }
  if (showTide) items.push("潮位: 気象庁の調和定数から推算");
  if (showMoon) items.push("潮回り・月齢: 天文計算");
  if (showSeaTemp) items.push("海水温: 推定値");

  return <SourceNoteLine items={items} className={className} />;
}
