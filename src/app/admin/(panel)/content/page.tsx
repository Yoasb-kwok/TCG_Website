"use client";

import { SiteContentManager } from "@/components/admin/site-content-manager";

export default function AdminContentPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">網站內容</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        編輯品牌、首頁 Banner、熱門商品、服務卡圖片與文案、單卡回收、關於我們內容與門市路線影片。熱門商品可手動揀選最多 4 件（飲品／零食除外），未揀滿的位置自動按已完成購買件數補上。
      </p>
      <div className="mt-6">
        <SiteContentManager />
      </div>
    </div>
  );
}
