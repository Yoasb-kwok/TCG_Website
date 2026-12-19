"use client";

import { ProductsTable } from "@/components/admin/products-table";

export default function AdminProductsPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">商品名單</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        這裡只建立貨品。售價和數量在「倉存」點算，撳「進貨」入庫，成本會同時記入損益。回收只適用於單卡：單卡的回收價和希望回收數量在建立或編輯時設定，收卡畫面只顯示。
      </p>
      <div className="mt-6">
        <ProductsTable />
      </div>
    </div>
  );
}
