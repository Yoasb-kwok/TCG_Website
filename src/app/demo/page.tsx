import { DemoCatalog } from "@/components/demo/demo-catalog";
import { demoCtaClass } from "@/components/demo/demo-look";
import { DEMO_SHOP } from "@/lib/demo-shop";

export default function DemoHomePage() {
  return (
    <>
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(56,189,248,0.18),transparent_52%),radial-gradient(ellipse_at_80%_0%,rgba(139,92,246,0.2),transparent_42%)]"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:py-16 lg:px-6">
          <p className="inline-flex max-w-full items-center rounded-full border border-[#c8a24a] bg-[#f5ebcf] px-3 py-1.5 text-xs font-medium text-[#080808] sm:text-sm">
            Pokémon TCG · 港幣 · 繁體中文
          </p>
          <h1 className="mt-5 max-w-4xl text-4xl font-bold tracking-tight text-[#0a0a09] sm:text-5xl lg:text-6xl lg:leading-[1.12]">
            {DEMO_SHOP.name}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-[#625f58] sm:text-lg">
            這是一間虛構示範店。可以瀏覽商品、加入購物車，並走到結帳。付款不會成立訂單。
          </p>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#625f58]">
            {DEMO_SHOP.address.zh}
            <span className="mx-2 text-slate-600">·</span>
            {DEMO_SHOP.mtr}
            <span className="mx-2 text-slate-600">·</span>
            {DEMO_SHOP.hours}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#catalog" className={demoCtaClass}>
              瀏覽商品
            </a>
          </div>
        </div>
      </section>
      <DemoCatalog />
    </>
  );
}
