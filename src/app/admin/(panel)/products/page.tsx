"use client";

import { PRODUCTS_PAGE_NOTE, ProductsTable } from "@/components/admin/products-table";

export default function AdminProductsPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">商品名單</h1>
      <p className="mt-1 text-sm text-muted-foreground">{PRODUCTS_PAGE_NOTE}</p>
      <div className="mt-6">
        <ProductsTable />
      </div>
    </div>
  );
}
