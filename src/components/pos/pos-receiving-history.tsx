"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PosShell } from "@/components/pos/pos-nav";
import { usePosTaxonomyChoices } from "@/components/pos/pos-shelf-filters";
import {
  downloadCsv,
  posBlackBtn,
  posCard,
  posGhostBtn,
  posInput,
  posKindLabel,
  posSelectClass,
  posSub,
  posTitle,
} from "@/components/pos/pos-ui";
import { PRODUCT_TYPES } from "@/lib/constants";
import { formatPrice } from "@/lib/format";
import {
  EMPTY_RECEIVING_FILTERS,
  formatHktDateTime,
  hasReceivingFilters,
  RECEIVING_PAGE_SIZE,
  RECEIVING_PRICE_BASES,
  receivingHistoryCsv,
  receivingHistoryParams,
  type ReceivingHistoryFilters,
  type ReceivingHistoryPage,
  type ReceivingHistoryRow,
  type ReceivingPriceBasis,
} from "@/lib/receiving-history";
import { cn } from "@/lib/utils";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";

const KINDS = [{ value: "", label: "全部" }, ...PRODUCT_TYPES] as const;

const fieldLabel = "flex flex-col gap-1.5 text-[13px] font-bold text-[#171514]";
const filterInput = cn(posInput, "h-10 rounded-[10px]");
const filterSelect = cn(posSelectClass(), "h-10 rounded-[10px]");

function toMoney(value: string): number | null {
  if (value.trim() === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

async function fetchHistory(filters: ReceivingHistoryFilters, extra: Record<string, string>) {
  const params = receivingHistoryParams(filters);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  const res = await fetch(`/api/pos/receipts/history?${params.toString()}`);
  const data = (await res.json()) as ReceivingHistoryPage & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "未能讀取收貨紀錄");
  return data;
}

export function PosReceivingHistory() {
  const { labelFor } = usePublicTaxonomy();
  const { series, rarities } = usePosTaxonomyChoices();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [kind, setKind] = useState("");
  const [setCode, setSetCode] = useState("");
  const [rarityTier, setRarityTier] = useState("");
  const [priceBasis, setPriceBasis] = useState<ReceivingPriceBasis>("cost");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ReceivingHistoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [complete, setComplete] = useState(true);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const filters = useMemo<ReceivingHistoryFilters>(
    () => ({
      from,
      to,
      type: kind,
      setCode,
      rarityTier,
      priceBasis,
      minPrice: toMoney(minPrice),
      maxPrice: toMoney(maxPrice),
    }),
    [from, to, kind, setCode, rarityTier, priceBasis, minPrice, maxPrice],
  );
  const filtered = hasReceivingFilters(filters);

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setLoading(true);
      fetchHistory(filters, { page: String(page), pageSize: String(RECEIVING_PAGE_SIZE) })
        .then((data) => {
          if (cancelled) return;
          setRows((current) => (page === 1 ? data.rows : [...current, ...data.rows]));
          setTotal(data.total);
          setComplete(page >= data.totalPages);
          setError("");
        })
        .catch((reason: unknown) => {
          if (cancelled) return;
          if (page === 1) setRows([]);
          setError(reason instanceof Error ? reason.message : "未能讀取收貨紀錄");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [filters, page]);

  const narrow = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const reset = () => {
    setFrom(EMPTY_RECEIVING_FILTERS.from);
    setTo(EMPTY_RECEIVING_FILTERS.to);
    setKind(EMPTY_RECEIVING_FILTERS.type);
    setSetCode(EMPTY_RECEIVING_FILTERS.setCode);
    setRarityTier(EMPTY_RECEIVING_FILTERS.rarityTier);
    setPriceBasis(EMPTY_RECEIVING_FILTERS.priceBasis);
    setMinPrice("");
    setMaxPrice("");
    setPage(1);
  };

  const labels = {
    type: (value: string) => posKindLabel(value, value),
    setCode: (value: string) => labelFor("SET_CODE", value),
    rarityTier: (value: string) => labelFor("RARITY", value),
  };

  const exportRecords = async () => {
    setExporting(true);
    setError("");
    try {
      const data = await fetchHistory(filters, { all: "1" });
      const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hong_Kong" }).format(new Date());
      downloadCsv(`pos-receiving-${stamp}.csv`, receivingHistoryCsv(data.rows, labels));
      if (!data.complete) setError(`紀錄太多，只匯出最新 ${data.rows.length} 筆。請收窄日期再匯出。`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "未能匯出紀錄");
    } finally {
      setExporting(false);
    }
  };

  const basisLabel = RECEIVING_PRICE_BASES.find((item) => item.value === priceBasis)?.label ?? "單位成本";

  return (
    <PosShell current="receiving">
      <div className="flex h-full min-h-0 flex-col gap-6 overflow-auto px-4 py-6 lg:px-16 lg:py-8">
        <div className="flex flex-col gap-4">
          <Link href="/pos/receiving" className={cn(posGhostBtn, "h-10 self-start px-4 text-[14px]")}>
            ← 返回倉存
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className={posTitle}>收貨紀錄</h1>
              <p className={posSub}>全部進貨入庫紀錄。時間以香港時間顯示，價錢單位為港幣。</p>
            </div>
            <button type="button" onClick={exportRecords} disabled={exporting || total === 0} className={posBlackBtn}>
              {exporting ? "匯出中…" : "匯出紀錄"}
            </button>
          </div>
        </div>

        <section className={cn(posCard, "flex flex-wrap items-end gap-4 p-5")} aria-label="篩選收貨紀錄">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-[13px] font-bold text-[#171514]">時間</legend>
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="開始日期"
                value={from}
                max={to || undefined}
                onChange={(event) => narrow(() => setFrom(event.target.value))}
                className={cn(filterInput, "w-[160px]")}
              />
              <span className="text-[#706c68]">至</span>
              <input
                type="date"
                aria-label="結束日期"
                value={to}
                min={from || undefined}
                onChange={(event) => narrow(() => setTo(event.target.value))}
                className={cn(filterInput, "w-[160px]")}
              />
            </div>
          </fieldset>
          <label className={fieldLabel}>
            類型
            <select aria-label="類型" value={kind} onChange={(event) => narrow(() => setKind(event.target.value))} className={filterSelect}>
              {KINDS.map((item) => (
                <option key={item.value || "all-kind"} value={item.value}>
                  {item.value ? posKindLabel(item.value, item.label) : "全部類型"}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldLabel}>
            系列編號
            <select aria-label="系列編號" value={setCode} onChange={(event) => narrow(() => setSetCode(event.target.value))} className={filterSelect}>
              <option value="">全部系列編號</option>
              {series.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldLabel}>
            稀有度
            <select aria-label="稀有度" value={rarityTier} onChange={(event) => narrow(() => setRarityTier(event.target.value))} className={filterSelect}>
              <option value="">全部稀有度</option>
              {rarities.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-[13px] font-bold text-[#171514]">價錢（HKD）</legend>
            <div className="flex items-center gap-2">
              <select
                aria-label="價錢類別"
                value={priceBasis}
                onChange={(event) => narrow(() => setPriceBasis(event.target.value as ReceivingPriceBasis))}
                className={filterSelect}
              >
                {RECEIVING_PRICE_BASES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <input
                inputMode="decimal"
                aria-label={`最低${basisLabel}`}
                placeholder="最低"
                value={minPrice}
                onChange={(event) => narrow(() => setMinPrice(event.target.value))}
                className={cn(filterInput, "w-[96px]")}
              />
              <span className="text-[#706c68]">–</span>
              <input
                inputMode="decimal"
                aria-label={`最高${basisLabel}`}
                placeholder="最高"
                value={maxPrice}
                onChange={(event) => narrow(() => setMaxPrice(event.target.value))}
                className={cn(filterInput, "w-[96px]")}
              />
            </div>
          </fieldset>
          <button type="button" onClick={reset} disabled={!filtered} className={cn(posGhostBtn, "h-10 px-4 text-[14px]")}>
            清除篩選
          </button>
        </section>

        <p className="text-[13px] text-[#706c68]">
          {loading && rows.length === 0 ? "載入中…" : `顯示 ${rows.length} / ${total} 筆`}
        </p>
        {error && <p className="text-[14px] font-bold text-[#9a3412]">{error}</p>}

        <div className={cn(posCard, "overflow-x-auto")}>
          <table className="w-full min-w-[1080px] text-left text-[14px]">
            <thead className="whitespace-nowrap bg-[#faf8f3] text-[13px] text-[#706c68]">
              <tr>
                <th className="px-4 py-3 font-bold">收貨時間（香港）</th>
                <th className="px-4 py-3 font-bold">商品</th>
                <th className="px-4 py-3 font-bold">類型</th>
                <th className="px-4 py-3 font-bold">系列編號</th>
                <th className="px-4 py-3 font-bold">稀有度</th>
                <th className="px-4 py-3 text-right font-bold">數量（收貨／尚餘）</th>
                <th className="px-4 py-3 text-right font-bold">單位成本</th>
                <th className="px-4 py-3 text-right font-bold">售價</th>
                <th className="px-4 py-3 font-bold">批次標籤／備註</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-[#ded6cb] align-top hover:bg-[#faf8f3]">
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[#706c68]">{formatHktDateTime(row.receivedAt)}</td>
                  <td className="px-4 py-3">
                    <p className="font-bold text-[#171514]">{row.name}</p>
                    {(row.sku || row.condition) && (
                      <p className="mt-0.5 text-[12px] text-[#706c68]">{[row.condition, row.sku].filter(Boolean).join(" · ")}</p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{row.type ? labels.type(row.type) : "—"}</td>
                  <td className="px-4 py-3">{row.setCode ? labels.setCode(row.setCode) : "—"}</td>
                  <td className="px-4 py-3">{row.rarityTier ? labels.rarityTier(row.rarityTier) : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    <span className="font-bold">+{row.quantity}</span>
                    {row.remaining != null && <span className="text-[#706c68]">／尚餘 {row.remaining}</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums">{formatPrice(row.unitCost)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    {row.unitPrice > 0 ? formatPrice(row.unitPrice) : "未定價"}
                  </td>
                  <td className="px-4 py-3 text-[#706c68]">
                    {row.lotCode && <span className="mr-1 rounded-full bg-[#e8dfff] px-2 py-0.5 text-[12px] font-bold text-[#171514]">{row.lotCode}</span>}
                    {row.note || (!row.lotCode ? "—" : "")}
                  </td>
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[#706c68]">
                    {filtered ? "沒有符合條件的收貨紀錄" : "未有收貨紀錄"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!complete && (
          <button
            type="button"
            onClick={() => setPage((current) => current + 1)}
            disabled={loading}
            className={cn(posGhostBtn, "self-center")}
          >
            {loading ? "載入中…" : "載入更多"}
          </button>
        )}
      </div>
    </PosShell>
  );
}
