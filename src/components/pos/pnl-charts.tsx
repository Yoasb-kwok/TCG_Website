"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { posCard } from "@/components/pos/pos-ui";
import { formatPrice } from "@/lib/format";
import {
  PNL_GRANULARITY_LABELS,
  formatMoneyTick,
  niceScale,
  pnlBreakdown,
  pnlSeriesIsEmpty,
  pnlSeriesTotals,
  type PnlBreakdownGroup,
  type PnlSeries,
} from "@/lib/pnl-series";
import type { PnlSummary } from "@/lib/pos-shared";
import { cn } from "@/lib/utils";

export const PNL_COLORS = {
  revenue: "#6d4aff",
  outflow: "#f08a24",
  netProfit: "#15803d",
  loss: "#b91c1c",
} as const;

type SeriesKey = "revenue" | "outflow" | "netProfit";

const SERIES: { key: SeriesKey; label: string; color: string }[] = [
  { key: "revenue", label: "收入", color: PNL_COLORS.revenue },
  { key: "outflow", label: "支出／成本", color: PNL_COLORS.outflow },
  { key: "netProfit", label: "淨利潤", color: PNL_COLORS.netProfit },
];

const CHART_HEIGHT = 280;
const TOOLTIP_WIDTH = 232;
const PAD = { top: 16, right: 12, bottom: 34, left: 56 };

function pct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function moneyTone(value: number) {
  return value < 0 ? "text-[#b91c1c]" : "text-[#171514]";
}

function ChartEmpty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mt-5 flex min-h-[180px] flex-col items-center justify-center rounded-[16px] border border-dashed border-[#ded6cb] bg-[#faf8f3] px-6 text-center">
      <p className="text-[15px] font-bold text-[#171514]">{title}</p>
      {hint && <p className="mt-1 text-[13px] text-[#706c68]">{hint}</p>}
    </div>
  );
}

function useElementWidth() {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width] as const;
}

export function PnlTrendChart({ series, periodLabel }: { series: PnlSeries | null; periodLabel: string }) {
  const [hidden, setHidden] = useState<SeriesKey[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [measure, measuredWidth] = useElementWidth();
  const points = series?.points ?? [];
  const totals = pnlSeriesTotals(points);
  const empty = pnlSeriesIsEmpty(series);
  const visible = SERIES.filter((item) => !hidden.includes(item.key));
  const bars = visible.filter((item) => item.key !== "netProfit");
  const showLine = visible.some((item) => item.key === "netProfit");

  const toggle = (key: SeriesKey) => {
    setHidden((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key);
      if (SERIES.length - current.length <= 1) return current;
      return [...current, key];
    });
  };

  const width = Math.max(measuredWidth, 280);
  const plotW = width - PAD.left - PAD.right;
  const plotH = CHART_HEIGHT - PAD.top - PAD.bottom;
  const n = Math.max(points.length, 1);
  const values = points.flatMap((point) => visible.map((item) => point[item.key]));
  const scale = niceScale(Math.min(0, ...values), Math.max(0, ...values), 4);
  const y = (value: number) => PAD.top + ((scale.max - value) / (scale.max - scale.min)) * plotH;
  const band = plotW / n;
  const gap = bars.length > 1 ? Math.min(4, band * 0.06) : 0;
  const groupW = Math.min(band * 0.74, bars.length * 30 + gap);
  const barW = bars.length > 0 ? (groupW - gap * (bars.length - 1)) / bars.length : 0;
  const center = (index: number) => PAD.left + band * index + band / 2;
  const labelStep = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 54))));
  const zeroY = y(0);
  const selected = active != null && active < points.length ? active : null;
  const selectedPoint = selected != null ? points[selected] : null;
  const tooltipLeft = (() => {
    if (selected == null) return 0;
    const right = center(selected) + Math.max(band / 2, 10) + 6;
    if (right + TOOLTIP_WIDTH <= width) return right;
    return Math.max(0, center(selected) - Math.max(band / 2, 10) - 6 - TOOLTIP_WIDTH);
  })();

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (points.length === 0) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setActive((current) => {
        const start = current ?? (step > 0 ? -1 : points.length);
        return Math.min(points.length - 1, Math.max(0, start + step));
      });
    } else if (event.key === "Escape") {
      setActive(null);
    }
  };

  return (
    <section className={cn(posCard, "p-5")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold">收入 vs 支出及淨利潤趨勢</h2>
          <p className="mt-1 text-[14px] text-[#706c68]">
            {periodLabel}
            {series ? ` · ${PNL_GRANULARITY_LABELS[series.granularity]}` : ""}
            。支出／成本 = 銷貨成本 + 開支，作廢單據不計。
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="顯示數列">
          {SERIES.map((item) => {
            const on = !hidden.includes(item.key);
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(item.key)}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-full border px-3 text-[13px] font-bold transition-colors",
                  on ? "border-[#171514] bg-white text-[#171514]" : "border-[#ded6cb] bg-[#faf8f3] text-[#a19c96]",
                )}
              >
                {item.key === "netProfit" ? (
                  <span className="relative inline-flex h-2.5 w-4 items-center" aria-hidden="true">
                    <span className="h-0.5 w-4 rounded" style={{ background: on ? item.color : "#cfc8bf" }} />
                    <span
                      className="absolute left-1/2 h-2 w-2 -translate-x-1/2 rounded-full"
                      style={{ background: on ? item.color : "#cfc8bf" }}
                    />
                  </span>
                ) : (
                  <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: on ? item.color : "#cfc8bf" }} aria-hidden="true" />
                )}
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2">
        {SERIES.map((item) => {
          const value = totals[item.key];
          return (
            <div key={item.key} className="rounded-[14px] bg-[#faf8f3] px-3 py-2.5">
              <dt className="flex items-center gap-1.5 text-[12px] font-bold text-[#706c68]">
                <span className="h-2 w-2 rounded-full" style={{ background: item.color }} aria-hidden="true" />
                {item.label}
              </dt>
              <dd className={cn("mt-0.5 text-[17px] font-bold tabular-nums sm:text-[20px]", moneyTone(value))}>
                {formatPrice(value)}
              </dd>
            </div>
          );
        })}
      </dl>

      {!series ? (
        <ChartEmpty title="載入損益資料…" />
      ) : empty ? (
        <ChartEmpty title="這段時間未有收入或支出" hint="完成銷售或記錄支出後，圖表會自動更新。" />
      ) : (
        <div
          ref={measure}
          className="relative mt-4 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-[#171514]"
          tabIndex={0}
          role="group"
          aria-label="收支趨勢圖，可用左右方向鍵逐期查看"
          onKeyDown={onKeyDown}
          onMouseLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
        >
          {measuredWidth > 0 && (
            <svg width={width} height={CHART_HEIGHT} className="block select-none" aria-hidden="true">
              {selected != null && (
                <rect x={PAD.left + band * selected} y={PAD.top} width={band} height={plotH} rx={6} fill="#171514" opacity={0.05} />
              )}
              {scale.ticks.map((tick) => (
                <g key={tick}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={y(tick)}
                    y2={y(tick)}
                    stroke={tick === 0 ? "#a19c96" : "#ece6dd"}
                    strokeDasharray={tick === 0 ? undefined : "3 4"}
                  />
                  <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize={11} fill="#706c68" className="tabular-nums">
                    {formatMoneyTick(tick)}
                  </text>
                </g>
              ))}
              <text x={4} y={PAD.top - 4} fontSize={10} fill="#a19c96">
                HK$
              </text>
              {points.map((point, index) =>
                bars.map((item, barIndex) => {
                  const value = point[item.key];
                  if (value === 0) return null;
                  const top = Math.min(y(value), zeroY);
                  const height = Math.max(1.5, Math.abs(y(value) - zeroY));
                  return (
                    <rect
                      key={`${point.key}-${item.key}`}
                      x={center(index) - groupW / 2 + barIndex * (barW + gap)}
                      y={top}
                      width={barW}
                      height={height}
                      rx={Math.min(4, barW / 2)}
                      fill={item.color}
                      opacity={selected == null || selected === index ? 1 : 0.45}
                    />
                  );
                }),
              )}
              {showLine && points.length > 1 && (
                <polyline
                  points={points.map((point, index) => `${center(index)},${y(point.netProfit)}`).join(" ")}
                  fill="none"
                  stroke={PNL_COLORS.netProfit}
                  strokeWidth={2.25}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {showLine &&
                points.map((point, index) => (
                  <circle
                    key={`${point.key}-net`}
                    cx={center(index)}
                    cy={y(point.netProfit)}
                    r={selected === index ? 5 : points.length > 40 ? 2 : 3.5}
                    fill={point.netProfit < 0 ? PNL_COLORS.loss : PNL_COLORS.netProfit}
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                ))}
              {points.map((point, index) =>
                index % labelStep === 0 || index === selected ? (
                  <text
                    key={`${point.key}-label`}
                    x={center(index)}
                    y={CHART_HEIGHT - PAD.bottom + 18}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={index === selected ? 700 : 400}
                    fill={index === selected ? "#171514" : "#706c68"}
                  >
                    {point.label}
                  </text>
                ) : null,
              )}
              {points.map((point, index) => (
                <rect
                  key={`${point.key}-hit`}
                  x={PAD.left + band * index}
                  y={0}
                  width={band}
                  height={CHART_HEIGHT}
                  fill="transparent"
                  onMouseEnter={() => setActive(index)}
                  onMouseMove={() => setActive(index)}
                  onClick={() => setActive(index)}
                />
              ))}
            </svg>
          )}
          {selectedPoint && (
            <div
              className="pointer-events-none absolute top-2 z-10 rounded-[14px] border border-[#ded6cb] bg-white/95 p-3 text-[13px] shadow-[0_10px_24px_rgba(74,44,22,0.16)] backdrop-blur"
              style={{ left: tooltipLeft, width: TOOLTIP_WIDTH }}
              role="status"
            >
              <p className="font-bold text-[#171514]">{selectedPoint.caption}</p>
              <dl className="mt-2 space-y-1 tabular-nums">
                <div className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1.5 whitespace-nowrap text-[#706c68]">
                    <span className="h-2 w-2 rounded-[2px]" style={{ background: PNL_COLORS.revenue }} />
                    收入
                  </dt>
                  <dd className="font-bold">{formatPrice(selectedPoint.revenue)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1.5 whitespace-nowrap text-[#706c68]">
                    <span className="h-2 w-2 rounded-[2px]" style={{ background: PNL_COLORS.outflow }} />
                    支出／成本
                  </dt>
                  <dd className="font-bold">{formatPrice(selectedPoint.outflow)}</dd>
                </div>
                <div className="flex justify-between gap-3 pl-3.5 text-[12px] text-[#706c68]">
                  <dt>銷貨成本</dt>
                  <dd>{formatPrice(selectedPoint.cogs)}</dd>
                </div>
                <div className="flex justify-between gap-3 pl-3.5 text-[12px] text-[#706c68]">
                  <dt>開支</dt>
                  <dd>{formatPrice(selectedPoint.expenses)}</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-[#ece6dd] pt-1">
                  <dt className="flex items-center gap-1.5 whitespace-nowrap text-[#706c68]">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: selectedPoint.netProfit < 0 ? PNL_COLORS.loss : PNL_COLORS.netProfit }}
                    />
                    淨利潤
                  </dt>
                  <dd className={cn("font-bold", moneyTone(selectedPoint.netProfit))}>{formatPrice(selectedPoint.netProfit)}</dd>
                </div>
                <div className="flex justify-between gap-3 text-[12px] text-[#706c68]">
                  <dt>銷售單數</dt>
                  <dd>{selectedPoint.saleCount}</dd>
                </div>
              </dl>
            </div>
          )}
          <table className="sr-only">
            <caption>收支趨勢（{periodLabel}）</caption>
            <thead>
              <tr>
                <th>時段</th>
                <th>收入</th>
                <th>支出／成本</th>
                <th>淨利潤</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.key}>
                  <td>{point.caption}</td>
                  <td>{formatPrice(point.revenue)}</td>
                  <td>{formatPrice(point.outflow)}</td>
                  <td>{formatPrice(point.netProfit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const INCOME_PALETTE = ["#6d4aff", "#a48bff", "#4c2fc4", "#c9b8ff", "#8b6cf0"];
const OUTFLOW_PALETTE = ["#f08a24", "#c2410c", "#ffb869", "#8a4b14", "#f6c48f", "#e0661b", "#a16207"];

function BreakdownPanel({
  title,
  group,
  palette,
  emptyLabel,
}: {
  title: string;
  group: PnlBreakdownGroup;
  palette: string[];
  emptyLabel: string;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const colorOf = (index: number) => palette[index % palette.length];

  return (
    <div className="rounded-[16px] border border-[#ece6dd] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold">{title}</h3>
        <p className="text-[17px] font-bold tabular-nums">{formatPrice(group.total)}</p>
      </div>
      {group.rows.length === 0 ? (
        <p className="mt-4 rounded-[12px] bg-[#faf8f3] px-3 py-4 text-center text-[13px] text-[#706c68]">{emptyLabel}</p>
      ) : (
        <>
          <div className="mt-3 flex h-3.5 w-full gap-0.5 overflow-hidden rounded-full bg-[#f3efe8]" aria-hidden="true">
            {group.rows.map((row, index) => (
              <span
                key={row.key}
                className="h-full transition-opacity first:rounded-l-full last:rounded-r-full"
                style={{
                  width: `${row.share * 100}%`,
                  minWidth: 3,
                  background: colorOf(index),
                  opacity: focus == null || focus === row.key ? 1 : 0.3,
                }}
                onMouseEnter={() => setFocus(row.key)}
                onMouseLeave={() => setFocus(null)}
              />
            ))}
          </div>
          <ul className="mt-3 space-y-1">
            {group.rows.map((row, index) => (
              <li
                key={row.key}
                className={cn(
                  "rounded-[10px] px-2 py-1.5 transition-colors",
                  focus === row.key ? "bg-[#faf8f3]" : "",
                )}
                onMouseEnter={() => setFocus(row.key)}
                onMouseLeave={() => setFocus(null)}
              >
                <div className="flex items-center gap-2 text-[14px]">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: colorOf(index) }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 font-bold leading-tight">{row.label}</span>
                  <span className="w-14 text-right text-[12px] tabular-nums text-[#706c68]">{pct(row.share)}</span>
                  <span className="w-24 text-right font-bold tabular-nums">{formatPrice(row.amount)}</span>
                </div>
                <div className="mt-1 ml-[18px] h-1.5 overflow-hidden rounded-full bg-[#f3efe8]">
                  <div className="h-full rounded-full" style={{ width: `${row.share * 100}%`, background: colorOf(index) }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function PnlBreakdownChart({ pnl, periodLabel }: { pnl: PnlSummary | null; periodLabel: string }) {
  const breakdown = pnl ? pnlBreakdown(pnl) : null;
  const outflow = pnl ? Math.round((pnl.cogs + pnl.expenses) * 100) / 100 : 0;

  return (
    <section className={cn(posCard, "p-5")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold">收支構成分析</h2>
          <p className="mt-1 text-[14px] text-[#706c68]">
            {periodLabel}收入按付款方式、支出／成本按類別拆分，金額與上方總數一致。
          </p>
        </div>
        {pnl && (
          <p className="rounded-[14px] bg-[#faf8f3] px-3 py-2 text-[13px] tabular-nums text-[#706c68]">
            收入 <b className="text-[#171514]">{formatPrice(pnl.revenue)}</b> − 支出／成本{" "}
            <b className="text-[#171514]">{formatPrice(outflow)}</b> = 淨利潤{" "}
            <b className={moneyTone(pnl.netProfit)}>{formatPrice(pnl.netProfit)}</b>
            {pnl.revenue > 0 ? ` · 淨利率 ${pct(pnl.netMargin)}` : ""}
          </p>
        )}
      </div>
      {!breakdown ? (
        <ChartEmpty title="載入損益資料…" />
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <BreakdownPanel title="收入來源（付款方式）" group={breakdown.income} palette={INCOME_PALETTE} emptyLabel="這段時間未有收入" />
          <BreakdownPanel
            title="支出／成本構成"
            group={breakdown.outflow}
            palette={OUTFLOW_PALETTE}
            emptyLabel="這段時間未有支出或成本"
          />
        </div>
      )}
    </section>
  );
}
