import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_PINNED_GAMES,
  PINNED_LIMIT_MESSAGE,
  defaultStorefrontGames,
  findGameTheme,
  gameThemeHref,
  generateGameSlug,
  parseStorefrontGames,
  pinnedGameThemes,
  shopGameThemes,
  storedStorefrontGames,
  visibleGameThemes,
  type StorefrontGameTheme,
} from "./storefront-games";

const HIDDEN_BY_DEFAULT = [
  "海賊王 ONE PIECE",
  "龍珠 Dragon Ball",
  "英雄聯盟",
  "高達卡牌遊戲 Gundam Card Game",
  "Disney Lorcana TCG",
  "Hololive OCG",
  "UNION ARENA",
  "Weiß Schwarz",
  "Ultraman Card Game",
  "數碼暴龍 DIGIMON",
  "五等分の花嫁 GYC",
  "Cyberpunk",
];

function theme(slug: string, patch: Partial<StorefrontGameTheme> = {}): StorefrontGameTheme {
  return {
    slug,
    label: slug.toUpperCase(),
    subtitle: "",
    href: "",
    visible: true,
    pinned: false,
    showTypeLinks: false,
    ...patch,
  };
}

test("TRTCG starts with 寶可夢 pinned and every other built-in line hidden", () => {
  const games = defaultStorefrontGames();
  assert.deepEqual(pinnedGameThemes(games).map((game) => game.label), ["寶可夢"]);
  assert.deepEqual(visibleGameThemes(games).map((game) => game.slug), ["pokemon"]);
  assert.deepEqual(shopGameThemes(games), []);
  const pokemon = findGameTheme(games, "pokemon");
  assert.equal(pokemon?.subtitle, "Pokémon TCG");
  assert.equal(pokemon?.showTypeLinks, true);
  assert.deepEqual(
    games.filter((game) => !game.visible).map((game) => game.label),
    HIDDEN_BY_DEFAULT,
  );
  assert.equal(findGameTheme(games, "league")?.subtitle, "符文戰場 Riftbound");
  assert.equal(parseStorefrontGames(games).ok, true);
});

test("visible themes that are not pinned go under 商品", () => {
  const games = [
    theme("pokemon", { pinned: true }),
    theme("one-piece"),
    theme("digimon", { visible: false }),
    theme("lorcana"),
  ];
  assert.deepEqual(pinnedGameThemes(games).map((game) => game.slug), ["pokemon"]);
  assert.deepEqual(shopGameThemes(games).map((game) => game.slug), ["one-piece", "lorcana"]);
  assert.deepEqual(visibleGameThemes(games).map((game) => game.slug), ["pokemon", "one-piece", "lorcana"]);
});

test("the top bar can hold zero to three pinned themes", () => {
  assert.equal(parseStorefrontGames([]).ok, true);
  assert.equal(parseStorefrontGames([theme("a")]).ok, true);
  const three = ["a", "b", "c"].map((slug) => theme(slug, { pinned: true }));
  assert.equal(parseStorefrontGames(three).ok, true);
  assert.deepEqual(parseStorefrontGames([...three, theme("d", { pinned: true })]), {
    ok: false,
    error: PINNED_LIMIT_MESSAGE,
  });
  assert.match(PINNED_LIMIT_MESSAGE, new RegExp(`最多置頂 ${MAX_PINNED_GAMES} 個`));
});

test("admin saves are checked with clear Chinese messages", () => {
  const fail = (input: unknown) => {
    const parsed = parseStorefrontGames(input);
    assert.equal(parsed.ok, false);
    return parsed.ok ? "" : parsed.error;
  };
  assert.match(fail({}), /格式不正確/);
  assert.match(fail([theme("a", { label: " " })]), /請輸入遊戲名稱/);
  assert.match(fail([theme("Bad Slug!")]), /代碼只可用英文小寫/);
  assert.match(fail([theme("a"), theme("A")]), /代碼「a」重複/);
  assert.match(fail([theme("a", { href: "https://evil.example" })]), /站內路徑/);
  assert.match(fail([theme("a", { href: "//evil.example" })]), /站內路徑/);
  assert.match(fail([theme("a", { visible: false, pinned: true })]), /已隱藏，不能置頂/);

  const parsed = parseStorefrontGames([
    { slug: " One-Piece ", label: " 海賊王 ", subtitle: " ONE PIECE ", href: "/products?search=OP", visible: true, pinned: true, extra: 1 },
  ]);
  assert.deepEqual(parsed, {
    ok: true,
    games: [
      {
        slug: "one-piece",
        label: "海賊王",
        subtitle: "ONE PIECE",
        href: "/products?search=OP",
        visible: true,
        pinned: true,
        showTypeLinks: false,
      },
    ],
  });
});

test("links default to the game's products page", () => {
  assert.equal(gameThemeHref(theme("one-piece")), "/products?game=one-piece");
  assert.equal(gameThemeHref(theme("op", { href: "/products?search=OP" })), "/products?search=OP");
});

test("a stored row that no longer passes the rules falls back to the starting list", () => {
  assert.deepEqual(storedStorefrontGames({ games: [theme("x", { pinned: true })] }).map((g) => g.slug), ["x"]);
  assert.deepEqual(storedStorefrontGames({ games: [] }), []);
  assert.deepEqual(storedStorefrontGames(null), defaultStorefrontGames());
  assert.deepEqual(storedStorefrontGames({ games: "nope" }), defaultStorefrontGames());
});

test("new game themes get a unique URL-safe code without the merchant typing one", () => {
  assert.equal(generateGameSlug("海賊王", "ONE PIECE Card Game", ["pokemon"]), "one-piece");
  assert.equal(generateGameSlug("海賊王", "ONE PIECE Card Game", ["pokemon", "one-piece"]), "one-piece-card-game");
  assert.equal(generateGameSlug("寶可夢", "", []), "pokemon");
  assert.equal(generateGameSlug("Pokémon 卡", "", ["pokemon"]), "pokemon-2");
  assert.equal(generateGameSlug("遊戲王", "", ["pokemon"]), "game");
  assert.equal(generateGameSlug("遊戲王", "", ["game", "game-2"]), "game-3");
  const long = generateGameSlug("x", "a".repeat(60), ["a".repeat(40)]);
  assert.equal(long, `${"a".repeat(38)}-2`);
  for (const slug of [long, generateGameSlug("Ω!", "", [])]) {
    const parsed = parseStorefrontGames([{ slug, label: "測試", visible: true }]);
    assert.equal(parsed.ok, true, slug);
  }
});
