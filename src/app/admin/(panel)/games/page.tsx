"use client";

import { GameThemeManager } from "@/components/admin/game-theme-manager";

export default function AdminGamesPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">遊戲主題</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        設定前台顯示的卡牌遊戲。最多 3 個可置頂到導覽列（可留空）；其餘顯示中的遊戲會放在「商品」選單及商品頁的遊戲欄。隱藏的遊戲不會在前台出現，商品資料會保留。
      </p>
      <div className="mt-6">
        <GameThemeManager />
      </div>
    </div>
  );
}
