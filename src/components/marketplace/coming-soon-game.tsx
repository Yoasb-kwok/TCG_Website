import type { CatalogGame } from "@/lib/games";
import { COMING_SOON_LABEL } from "@/lib/storefront-game-lines";

export function ComingSoonGame({ game }: { game: CatalogGame }) {
  return (
    <section
      id="storefront-coming-soon"
      role="status"
      aria-label={`${game.label} ${COMING_SOON_LABEL}`}
      className="flex min-h-[28rem] flex-col items-center justify-center rounded-[16px] bg-white px-8 py-16 text-center shadow-trtcg-card"
    >
      <h2 className="text-[28px] font-medium leading-[1.35] text-trtcg-ink">{game.label}</h2>
      {game.secondary ? (
        <p className="mt-2 text-[16px] leading-[1.65] text-trtcg-muted">{game.secondary}</p>
      ) : null}
      <p className="mt-8 text-[40px] font-medium leading-[1.3] text-trtcg-header">{COMING_SOON_LABEL}</p>
      <p className="mt-4 text-[16px] leading-[1.7] text-trtcg-muted">
        此遊戲線尚未開賣。
        <br />
        現有<span className="whitespace-nowrap">單卡</span>、<span className="whitespace-nowrap">封盒</span>與<span className="whitespace-nowrap">配件</span>，請到全部商品或 Pokémon TCG 選購。
      </p>
    </section>
  );
}
