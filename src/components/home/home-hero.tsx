"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { HomeBannerItem, HomeHeroLayout } from "@/lib/home-hero";
import { cn } from "@/lib/utils";

const COVER_AUTOPLAY_MS = 5000;

/** Shown behind the copy when an uploaded image fails to load. */
const HERO_ATMOSPHERE =
  "linear-gradient(139deg, rgb(8, 8, 12) 13%, rgb(61, 44, 120) 47%, rgb(224, 163, 40) 84%)";

function coverLabel(banner: HomeBannerItem): string {
  return [banner.title.trim(), banner.subtitle.trim()].filter(Boolean).join(" ");
}

export function BannerOverlay({ banner, size }: { banner: HomeBannerItem; size: "hero" | "tile" }) {
  const title = banner.title.trim();
  const subtitle = banner.subtitle.trim();
  if (!title && !subtitle) return null;
  const hero = size === "hero";
  return (
    <>
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
        aria-hidden
      />
      <div
        data-banner-overlay
        className={cn(
          "absolute inset-x-0 bottom-0 flex flex-col items-start text-left",
          hero ? "gap-2 p-5 sm:p-7 lg:p-9" : "gap-1 p-3 lg:p-4",
        )}
      >
        <span className={cn("block bg-trtcg-gold", hero ? "h-[3px] w-10" : "h-[2px] w-6")} aria-hidden />
        {title ? (
          <p
            className={cn(
              "line-clamp-2 font-medium text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.55)]",
              hero ? "text-[24px] leading-[1.2] sm:text-[32px] lg:text-[38px]" : "text-[17px] leading-[1.25] lg:text-[18px]",
            )}
          >
            {title}
          </p>
        ) : null}
        {subtitle ? (
          <p
            className={cn(
              "line-clamp-2 text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]",
              hero ? "max-w-[560px] text-[14px] leading-[1.5] sm:text-[16px]" : "text-[12px] leading-[1.4] lg:text-[13px]",
            )}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </>
  );
}

function BannerFrame({
  banner,
  size,
  eager = false,
}: {
  banner: HomeBannerItem;
  size: "hero" | "tile";
  eager?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const label = coverLabel(banner);
  const href = banner.href.trim();
  const overlay = banner.showOverlay || broken;

  const frame = (
    <div
      className="relative aspect-[1180/720] w-full overflow-hidden bg-trtcg-header"
      style={broken ? { backgroundImage: HERO_ATMOSPHERE } : undefined}
    >
      {broken ? null : (
        // Uploads may be a data URL or a host outside next/image remotePatterns.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={banner.image}
          alt={overlay ? "" : label}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      )}
      {overlay ? <BannerOverlay banner={banner} size={size} /> : null}
    </div>
  );

  if (!href) return frame;
  return (
    <Link
      href={href}
      aria-label={label || undefined}
      className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trtcg-gold"
    >
      {frame}
    </Link>
  );
}

export function HomeHero({ layout }: { layout: HomeHeroLayout }) {
  const { slides } = layout;
  const tiles = layout.tiles.flatMap((tile, position) => (tile ? [{ tile, position }] : []));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const current = index % slides.length;
  const slide = slides[current] ?? slides[0];

  useEffect(() => {
    if (slides.length < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => {
      setIndex((value) => (value + 1) % slides.length);
    }, COVER_AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [index, paused, slides.length]);

  return (
    <section className="py-4 lg:mx-auto lg:w-full lg:max-w-[1280px] lg:px-6 lg:py-6 xl:px-0" aria-label="首頁封面">
      <h1 className="sr-only" aria-live="polite">
        {coverLabel(slide)}
      </h1>
      <div className="lg:flex lg:items-start lg:gap-3">
        <div
          className={cn("min-w-0", tiles.length ? "lg:flex-[3.13]" : "lg:flex-1")}
          aria-roledescription="carousel"
          data-banner-carousel
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              setIndex((value) => (value + 1) % slides.length);
            }
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              setIndex((value) => (value - 1 + slides.length) % slides.length);
            }
          }}
        >
          <div className="overflow-hidden bg-black">
            {slides.map((item, i) => (
              <div
                key={item.id}
                data-banner-slot="hero"
                hidden={i !== current}
                aria-roledescription="slide"
                aria-label={`${i + 1} / ${slides.length}`}
              >
                <BannerFrame banner={item} size="hero" eager={i === 0} />
              </div>
            ))}
          </div>
          {slides.length > 1 ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              {slides.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`第 ${i + 1} 張 Banner：${coverLabel(item)}`}
                  aria-current={i === current ? "true" : undefined}
                  onClick={() => setIndex(i)}
                  className={cn(
                    "h-2 rounded-full transition-all",
                    i === current ? "w-8 bg-trtcg-header" : "w-2 bg-trtcg-header/35 hover:bg-trtcg-header/60",
                  )}
                />
              ))}
            </div>
          ) : null}
        </div>
        {tiles.length ? (
          <div className="hidden min-w-0 flex-1 flex-col gap-3 lg:flex" data-banner-tiles>
            {tiles.map(({ tile, position }) => (
              <div key={tile.id} data-banner-slot={`tile_${position + 1}`}>
                <BannerFrame banner={tile} size="tile" />
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {tiles.length ? (
        <>
          <p className="px-4 pt-3 text-[14px] leading-[1.45] text-trtcg-muted lg:hidden">左右滑動，探索更多</p>
          <div className="mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 lg:hidden">
            {tiles.map(({ tile }) => (
              <div key={tile.id} className="w-[82vw] max-w-[420px] shrink-0 snap-start">
                <BannerFrame banner={tile} size="tile" />
              </div>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
