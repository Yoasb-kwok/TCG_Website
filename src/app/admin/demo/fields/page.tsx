import { MembershipTierFields } from "@/components/admin/membership-tier-fields";
import { cardCategoryChoices } from "@/lib/card-category";
import { fallbackTaxonomyGroups } from "@/lib/taxonomy-fallback";

export const metadata = { title: "示範欄位" };

export default function DemoFieldsPage() {
  const groups = fallbackTaxonomyGroups();
  const selectClass = "mt-1 w-full rounded-md border border-[#ded6cb] bg-white px-2 py-2";
  return (
    <div className="space-y-8 p-6">
      <section className="max-w-lg space-y-3 rounded-xl border border-[#ded6cb] bg-white p-4">
        <h1 className="text-lg font-medium">編輯商品</h1>
        <p className="text-sm text-[#706c68]">單卡 · 示範</p>
        <label className="block text-sm">
          系列編號
          <select className={selectClass} defaultValue="" size={8} aria-label="系列編號">
            <option value="">請選擇</option>
            {groups.SET_CODE.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          稀有度
          <select className={selectClass} defaultValue="" size={6} aria-label="稀有度">
            <option value="">請選擇</option>
            {groups.RARITY.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          卡種
          <select className={selectClass} defaultValue="" size={4} aria-label="卡種">
            {cardCategoryChoices().map((option) => (
              <option key={option.value || "unset"} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-[#706c68]">未設定時，網店不會顯示卡種。</span>
        </label>
        <label className="block text-sm">
          卡種（已選道具）
          <select className={selectClass} defaultValue="道具" aria-label="卡種已選道具">
            {cardCategoryChoices().map((option) => (
              <option key={`set-${option.value || "unset"}`} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          卡種（已選場地）
          <select className={selectClass} defaultValue="場地" aria-label="卡種已選場地">
            {cardCategoryChoices().map((option) => (
              <option key={`stadium-${option.value || "unset"}`} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" />
          是否需回收
        </label>
        <p className="text-xs text-[#706c68]">
          編輯商品會把這個勾選以 needsBuyback 送到 PATCH /api/admin/products/:id。欄位未建立前不會寫入其他表。
        </p>
      </section>
      <MembershipTierFields />
    </div>
  );
}
