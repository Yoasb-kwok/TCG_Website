"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { FoundationButton } from "@/components/foundations/button";
import { homeContainer } from "@/components/home/home-layout";
import { bannerIsDesignedArtwork, heroUsesBuiltinArtwork } from "@/lib/home-hero";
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

function DesignedCover({
  slides,
  index,
  onGo,
  onSelect,
  onError,
}: {
  slides: HomeBannerItem[];
  index: number;
  onGo: (delta: number) => void;
  onSelect: (next: number) => void;
  onError: () => void;
}) {
  const slide = slides[index] ?? slides[0];
  const label = coverLabel(slide);
  const href = slide.href.trim();
  const artwork = (
    <Image
      key={slide.image}
      src={slide.image}
      alt={label}
      width={1180}
      height={720}
      sizes="(min-width: 1280px) 1280px, 100vw"
      unoptimized
      preload={index === 0}
      className="block h-auto w-full"
      style={{ width: "100%", height: "auto" }}
      onError={onError}
    />
  );

  return (
    <section className={`${homeContainer} py-6 sm:py-8`} aria-roledescription="carousel" aria-label="首頁封面">
      <h1 className="sr-only" aria-live="polite">
        {label}
      </h1>
      <div className="overflow-hidden rounded-[24px] border border-trtcg-badge-border bg-black shadow-trtcg-float">
        {href ? (
          <Link
            href={href}
            className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-trtcg-gold"
          >
            {artwork}
          </Link>
        ) : (
          artwork
        )}
      </div>
      {slides.length > 1 ? (
        <div className="mt-4 flex items-center justify-center gap-3">
          <FoundationButton
            type="button"
            variant="secondary"
            aria-label="上一張 Banner"
            onClick={() => onGo(-1)}
            className="w-[50px] px-0"
          >
            ←
          </FoundationButton>
          <div className="flex items-center gap-2">
            {slides.map((item, i) => (
              <button
                key={item.id}
                type="button"
                aria-label={`第 ${i + 1} 張 Banner：${coverLabel(item)}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => onSelect(i)}
                className={cn(
                  "h-2 rounded-full transition-all",
                  i === index ? "w-8 bg-trtcg-header" : "w-2 bg-trtcg-header/35 hover:bg-trtcg-header/60",
                )}
              />
            ))}
          </div>
          <FoundationButton
            type="button"
            variant="secondary"
            aria-label="下一張 Banner"
            onClick={() => onGo(1)}
            className="w-[50px] px-0"
          >
            →
          </FoundationButton>
        </div>
      ) : null}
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

  if (designed) {
    return (
      <DesignedCover
        slides={slides}
        index={index % slides.length}
        onGo={go}
        onSelect={setIndex}
        onError={() => setBroken(slide.image)}
      />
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
