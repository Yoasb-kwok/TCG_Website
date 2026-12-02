import Link from "next/link";
import { FoundationButton } from "@/components/foundations/button";
import { HomeHero } from "@/components/home/home-hero";
import { homeContainer } from "@/components/home/home-layout";
import { HomeProductCard } from "@/components/home/home-product-card";
import { HomeServices } from "@/components/home/home-services";
import { getHomeContent, getHomeServices } from "@/lib/site-content";

export default async function HomePage() {
  const [homeContent, services] = await Promise.all([getHomeContent(), getHomeServices()]);
  const featured = homeContent.featuredProducts.slice(0, 4);

  return (
    <>
      <HomeHero banners={homeContent.banners} />

      <section className={`${homeContainer} flex flex-col gap-8 pt-16 pb-8`}>
        <div className="flex items-center gap-[24px]">
          <h2 className="text-[32px] font-medium leading-[1.3] text-trtcg-ink xl:text-[40px]">熱門商品</h2>
          <FoundationButton variant="quiet" className="w-[160px]" render={<Link href="/products" />}>
            查看全部 →
          </FoundationButton>
        </div>
        {featured.length === 0 ? (
          <p className="text-[16px] text-trtcg-muted">暫無有貨的熱門商品</p>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {featured.map((product) => (
              <HomeProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      <HomeServices services={services} />
    </>
  );
}
