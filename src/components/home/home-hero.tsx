"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FoundationButton } from "@/components/foundations/button";
import { homeContainer } from "@/components/home/home-layout";
import { bannerIsDesignedArtwork, heroUsesBuiltinArtwork, splitDesignedCover } from "@/lib/home-hero";
import type { HomeBannerItem } from "@/lib/site-content";
import { cn } from "@/lib/utils";

const FALLBACK_SLIDE: HomeBannerItem = {
  id: "scarlet-violet-151",
  title: "Scarlet & Violet 151",
  subtitle: "香港現貨 · 單卡及封盒",
  image: "",
  href: "/products?cardSet=151",
  gradient: "",
};

/** Soft frames 5:2 and 18:157 share this atmosphere. */
const HERO_ATMOSPHERE =
  "linear-gradient(139deg, rgb(8, 8, 12) 13%, rgb(61, 44, 120) 47%, rgb(224, 163, 40) 84%)";

function coverLabel(slide: HomeBannerItem): string {
  return [slide.title.trim(), slide.subtitle.trim()].filter(Boolean).join(" ");
}

function BuiltinHeroArtwork() {
  return (
    <div className="absolute inset-0">
      <Image
        src="/brand/home/ambient-light.svg"
        alt=""
        width={420}
        height={420}
        unoptimized
        preload
        className="absolute top-[-40px] right-[-20px] w-[280px] opacity-80 sm:w-[360px]"
      />
      <div className="absolute top-6 right-[18%] hidden h-[280px] w-[200px] items-center justify-center sm:flex">
        <div className="-rotate-12">
          <Image
            src="/brand/home/charizard-ex.png"
            alt=""
            width={168}
            height={234}
            unoptimized
            preload
            className="h-[210px] w-[150px] object-contain shadow-trtcg-float lg:h-[250px] lg:w-[178px]"
          />
        </div>
      </div>
      <div className="absolute top-10 right-[4%] flex h-[280px] w-[200px] items-center justify-center">
        <div className="rotate-[8deg]">
          <Image
            src="/brand/home/umbreon-vmax.png"
            alt=""
            width={168}
            height={234}
            unoptimized
            preload
            className="h-[210px] w-[150px] object-contain shadow-trtcg-float lg:h-[250px] lg:w-[178px]"
          />
        </div>
      </div>
      <Image
        src="/brand/home/scarlet-violet-151.png"
        alt=""
        width={140}
        height={82}
        unoptimized
        preload
        className="absolute top-4 right-[42%] hidden h-[72px] w-[120px] object-contain lg:block"
      />
    </div>
  );
}

const COVER_AUTOPLAY_MS = 5000;

function CoverArtwork({
  slide,
  sizes,
  preload = false,
  onError,
}: {
  slide: HomeBannerItem;
  sizes: string;
  preload?: boolean;
  onError?: () => void;
}) {
  const label = coverLabel(slide);
  const href = slide.href.trim();
  const image = (
    <Image
      src={slide.image}
      alt={label}
      width={1180}
      height={720}
      sizes={sizes}
      unoptimized
      preload={preload}
      className="block h-auto w-full"
      style={{ width: "100%", height: "auto" }}
      onError={onError}
    />
  );
  if (!href) return image;
  return (
    <Link
      href={href}
      className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trtcg-gold"
    >
      {image}
    </Link>
  );
}

function SplitCover({
  slides,
  tiles,
}: {
  slides: HomeBannerItem[];
  tiles: HomeBannerItem[];
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const slide = slides[index % slides.length] ?? slides[0];

  useEffect(() => {
    if (slides.length < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => {
      setIndex((current) => (current + 1) % slides.length);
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
          className="min-w-0 lg:flex-[3.13]"
          aria-roledescription="carousel"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              setIndex((current) => (current + 1) % slides.length);
            }
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              setIndex((current) => (current - 1 + slides.length) % slides.length);
            }
          }}
        >
          <div className="overflow-hidden bg-black">
            <CoverArtwork
              key={slide.image}
              slide={slide}
              sizes="(min-width: 1024px) 75vw, 100vw"
              preload={index === 0}
            />
          </div>
          {slides.length > 1 ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              {slides.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`第 ${i + 1} 張 Banner：${coverLabel(item)}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => setIndex(i)}
                  className={cn(
                    "h-2 rounded-full transition-all",
                    i === index ? "w-8 bg-trtcg-header" : "w-2 bg-trtcg-header/35 hover:bg-trtcg-header/60",
                  )}
                />
              ))}
            </div>
          ) : null}
        </div>
        <div className="hidden min-w-0 flex-1 flex-col gap-3 lg:flex">
          {tiles.map((tile) => (
            <CoverArtwork
              key={tile.id}
              slide={tile}
              sizes="(min-width: 1024px) 24vw, 80vw"
            />
          ))}
        </div>
      </div>
      <p className="px-4 pt-3 text-[14px] leading-[1.45] text-trtcg-muted lg:hidden">左右滑動，探索更多</p>
      <div className="mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 lg:hidden">
        {tiles.map((tile) => (
          <div key={tile.id} className="w-[82vw] max-w-[420px] shrink-0 snap-start">
            <CoverArtwork slide={tile} sizes="82vw" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function HomeHero({ banners }: { banners: HomeBannerItem[] }) {
  const slides = banners.length > 0 ? banners : [FALLBACK_SLIDE];
  const [index, setIndex] = useState(0);
  const [broken, setBroken] = useState<string | null>(null);
  const slide = slides[index % slides.length] ?? slides[0];
  const builtin = heroUsesBuiltinArtwork(slide);
  const designed = bannerIsDesignedArtwork(slide.image) && broken !== slide.image;
  const showPhoto = !builtin && !designed && slide.image && broken !== slide.image;

  const go = (delta: number) => {
    setIndex((current) => (current + delta + slides.length) % slides.length);
  };

  const split = splitDesignedCover(slides);
  if (split && slides.every((item) => broken !== item.image)) {
    return <SplitCover slides={split.slides} tiles={split.tiles} />;
  }

  if (designed) {
    return (
      <section className={`${homeContainer} py-6 sm:py-8`} aria-label="首頁封面">
        <h1 className="sr-only">{coverLabel(slide)}</h1>
        <CoverArtwork
          slide={slide}
          sizes="(min-width: 1280px) 1280px, 100vw"
          preload
          onError={() => setBroken(slide.image)}
        />
      </section>
    );
  }

  return (
    <section className={`${homeContainer} py-8`}>
      <div
        key={slide.id}
        className="relative min-h-[280px] overflow-hidden rounded-[24px] border border-trtcg-badge-border shadow-trtcg-float sm:min-h-[340px]"
        style={{ backgroundImage: HERO_ATMOSPHERE }}
        aria-label={slide.title}
      >
        {builtin ? <BuiltinHeroArtwork /> : null}
        {showPhoto ? (
          // Uploads may be a data URL or a host outside next/image remotePatterns.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={slide.image}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => setBroken(slide.image)}
          />
        ) : null}
        {!builtin && !showPhoto ? (
          <p className="absolute inset-0 grid place-items-center text-[14px] text-white/80">圖片未能載入</p>
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />
        <div className="relative flex min-h-[280px] max-w-[640px] flex-col items-start justify-center gap-4 p-6 sm:min-h-[340px] sm:p-10">
          {slide.title === "Scarlet & Violet 151" ? (
            <h1
              className="text-[40px] font-medium leading-none text-white sm:text-[56px]"
              style={{ fontFamily: "var(--font-dm), var(--font-sans), sans-serif" }}
              aria-live="polite"
            >
              <span className="block">Scarlet &</span>
              <span className="block">
                Violet{" "}
                <span className="font-normal italic" style={{ fontFamily: "var(--font-playfair), serif" }}>
                  151
                </span>
              </span>
            </h1>
          ) : (
            <h1 className="text-[36px] font-medium leading-none text-white sm:text-[48px]" aria-live="polite">
              {slide.title}
            </h1>
          )}
          <p className="max-w-[420px] text-[16px] leading-[1.65] text-white/90">{slide.subtitle}</p>
          <div className="flex gap-[12px]">
            <FoundationButton
              type="button"
              variant="secondary"
              aria-label="上一張 Banner"
              onClick={() => go(-1)}
              className="w-[50px] px-0"
            >
              ←
            </FoundationButton>
            <FoundationButton
              type="button"
              variant="secondary"
              aria-label="下一張 Banner"
              onClick={() => go(1)}
              className="w-[50px] px-0"
            >
              →
            </FoundationButton>
          </div>
        </div>
      </div>
    </section>
  );
}
