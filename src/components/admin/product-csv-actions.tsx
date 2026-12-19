"use client";

import { useRef, useState } from "react";
import { Download, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileInput } from "@/components/ui/file-input";

interface ImportError {
  row: number;
  message: string;
}

interface ImportResult {
  created: number;
  skipped: number;
  errors: ImportError[];
}

const CSV_FIELDS: [string, string, string][] = [
  ["name", "是", "商品名稱"],
  ["type", "是", "SINGLE / BOOSTER_PACK / SEALED_BOX / ACCESSORY"],
  ["setCode", "單卡必填", "系列編號 (M3, SV3 等)"],
  ["rarityTier", "單卡必填", "稀有度分類 (RR, SR, AR 等)"],
  ["cardNumber", "否", "卡號 (如 045)"],
  ["cardSet", "否", "卡包系列顯示名"],
  ["rarity", "否", "稀有度顯示名"],
  ["cardCategory", "否", "POKEMON / TRAINER / ITEM / ENERGY / STADIUM"],
  ["pokemonType", "否", "屬性 (草/火/水/雷 等)"],
  ["condition", "否", "品相狀態 (預設依 type)"],
  ["isFoil", "否", "true / false"],
  ["price", "是", "價格 (HKD)"],
  ["stock", "是", "庫存數量"],
  ["description", "否", "商品描述（繁中）。空白時單卡會用系列／卡號自動產生"],
];

export function ProductCsvActions({ onImported }: { onImported?: () => void }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/admin/export");
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "匯出失敗");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const header = res.headers.get("Content-Disposition") ?? "";
      const match = header.match(/filename="([^"]+)"/);
      a.href = url;
      a.download = match?.[1] ?? "product-export.zip";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "匯出失敗");
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setImportError("請先選擇 CSV 檔案");
      return;
    }

    setImporting(true);
    setImportError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/import", { method: "POST", body: formData });
      const data = (await res.json()) as ImportResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "匯入失敗");
      }
      setResult(data);
      if (data.created > 0) onImported?.();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "匯入失敗");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
      setHasFile(false);
    }
  };

  const openImport = (open: boolean) => {
    setImportOpen(open);
    if (open) {
      setResult(null);
      setImportError(null);
      setHasFile(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => openImport(true)}>
        <Upload className="mr-1 h-4 w-4" />
        匯入 CSV
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={handleExport}
        disabled={exporting}
        title="下載 ZIP（內含 UTF-8 product.csv）"
      >
        {exporting ? (
          <Loader2 className="mr-1 h-4 w-4 animate-spin" />
        ) : (
          <Download className="mr-1 h-4 w-4" />
        )}
        {exporting ? "匯出中..." : "匯出 CSV"}
      </Button>
      {exportError ? (
        <p role="alert" className="basis-full text-right text-sm text-red-600 dark:text-red-400">
          {exportError}
        </p>
      ) : null}

      <Dialog open={importOpen} onOpenChange={openImport}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>匯入商品 CSV</DialogTitle>
            <DialogDescription>
              上傳 UTF-8 CSV 建立新商品，每行一筆商品（含一個變體）。Excel 請另存為「CSV UTF-8」。已存在的
              slug 會跳過，不會覆寫。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <FileInput
              ref={fileRef}
              id="product-csv-import"
              aria-label="CSV 檔"
              accept=".csv,text/csv"
              disabled={importing}
              onChange={(e) => setHasFile(Boolean(e.target.files?.length))}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a
                href="/api/admin/import-template"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                <Download className="h-4 w-4" />
                下載範本
              </a>
              <Button type="button" onClick={handleImport} disabled={importing || !hasFile}>
                {importing ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-1 h-4 w-4" />
                )}
                {importing ? "匯入中..." : "開始匯入"}
              </Button>
            </div>
          </div>

          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">CSV 欄位說明</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border">
                    <th className="py-1 pr-4">欄位</th>
                    <th className="py-1 pr-4">必填</th>
                    <th className="py-1">說明</th>
                  </tr>
                </thead>
                <tbody>
                  {CSV_FIELDS.map(([field, required, note]) => (
                    <tr key={field}>
                      <td className="py-1 pr-4 font-mono">{field}</td>
                      <td className="py-1 pr-4">{required}</td>
                      <td className="py-1">{note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          {importError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
            >
              {importError}
            </div>
          ) : null}

          {result ? (
            <section className="rounded-lg border border-border p-4">
              <h3 className="text-sm font-semibold">匯入結果</h3>
              <div className="mt-2 flex gap-6 text-sm">
                <div className="text-green-600 dark:text-green-400">
                  <span className="text-xl font-bold">{result.created}</span> 新增
                </div>
                <div className="text-yellow-600 dark:text-yellow-400">
                  <span className="text-xl font-bold">{result.skipped}</span> 跳過
                </div>
                <div className="text-red-600 dark:text-red-400">
                  <span className="text-xl font-bold">{result.errors.length}</span> 失敗
                </div>
              </div>
              {result.errors.length > 0 ? (
                <div className="mt-3 max-h-48 overflow-y-auto rounded-lg border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-muted">
                      <tr>
                        <th className="px-3 py-1.5">行號</th>
                        <th className="px-3 py-1.5">錯誤</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.errors.map((err) => (
                        <tr key={`${err.row}-${err.message}`} className="border-t border-border">
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">{err.row}</td>
                          <td className="px-3 py-1.5 text-red-600 dark:text-red-400">{err.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
