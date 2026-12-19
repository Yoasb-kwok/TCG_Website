"use client";

import { PRODUCTS_PAGE_NOTE, ProductsTable } from "@/components/admin/products-table";
import { PosShell } from "@/components/pos/pos-nav";
import { posSub, posTitle } from "@/components/pos/pos-ui";
import { TaxonomyProvider } from "@/providers/taxonomy-provider";

export function PosProducts() {
  return (
    <PosShell current="products">
      <TaxonomyProvider>
        <div className="merchant-canvas h-full overflow-y-auto px-4 py-6 lg:px-16 lg:py-8">
          <h1 className={posTitle}>商品名單</h1>
          <p className={posSub}>{PRODUCTS_PAGE_NOTE}</p>
          <div className="mt-6">
            <ProductsTable />
          </div>
        </div>
      </TaxonomyProvider>
    </PosShell>
  );
}
