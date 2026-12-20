"use client";

import { TaxonomyManager } from "@/components/admin/taxonomy-manager";

export default function AdminTaxonomyPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">標籤管理</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        管理系列編號、稀有度、卡號、屬性與商品類型。停用（隱藏）後，前台對應的篩選選項不再顯示。商品與分類資料會保留。遊戲及導覽列置頂請到「遊戲主題」。
      </p>
      <div className="mt-6">
        <TaxonomyManager variant="page" />
      </div>
    </div>
  );
}
