/** 對應標籤管理 PRODUCT_TYPE 的 value */
export type ProductType = string;

export interface ProductImage {
  id: string;
  url: string;
  alt: string | null;
}

export interface ProductVariant {
  id: string;
  condition: string;
  isFoil: boolean;
  price: number;
  stock: number;
  /** Standing catalog buyback price in HKD. Null or omitted means unset. */
  buybackPrice?: number | null;
  /** Target quantity the shop hopes to buy. Null or omitted means unset. */
  targetBuybackQty?: number | null;
  /** 是否需回收。與回收價、希望回收數量獨立。未設定時當作否。 */
  needsBuyback?: boolean;
  sku: string;
  /** 未設定時為 null 或缺省 */
  barcode?: string | null;
  /** 預購規格。未設定時當作現貨。 */
  isPreorder?: boolean;
  /** 指定特價，不計積分。未設定時當作一般商品。 */
  designatedSale?: boolean;
}

export interface ProductWithVariants {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  type: ProductType;
  cardSet: string | null;
  cardNumber: string | null;
  rarity: string | null;
  setCode?: string | null;
  rarityTier?: string | null;
  /**
   * 資料庫裡的系列與稀有度，尚未套用卡名或 SKU 推斷。
   * 單卡 Moon Road 分組只讀這三欄。
   */
  storedSetCode?: string | null;
  storedRarity?: string | null;
  storedRarityTier?: string | null;
  cardCategory?: string | null;
  pokemonType: string | null;
  language: string;
  /** Catalog game slug. Missing values are Pokémon. */
  game?: string | null;
  externalCardId?: string | null;
  variants: ProductVariant[];
  images: ProductImage[];
}

/** A card from the self-hosted catalog. It is not a sellable SKU. */
export interface CatalogSearchHit {
  id: string;
  setCode: string;
  setNameZhTw: string | null;
  collectorNumber: string;
  altCollectorNumber: string | null;
  nameZhTw: string | null;
  nameJa: string | null;
  nameEn: string | null;
  imageUrl: string | null;
  rarity: string | null;
}

export interface ProductsResponse {
  products: ProductWithVariants[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  /** Set codes on the current category, before the series checkboxes themselves. */
  selectionSetCodes: string[];
  filters: {
    cardSets: string[];
    rarities: string[];
    pokemonTypes: string[];
    setCodes: string[];
    rarityTiers: string[];
    types: string[];
    languages: string[];
  };
  /** Present when the search also checked the card catalog. */
  catalog?: {
    cards: CatalogSearchHit[];
    total: number;
  };
  /**
   * 單卡列表這一頁用到的系列名稱，鍵是商品上的系列代碼。
   * 只在單卡列表出現。
   */
  seriesNames?: Record<string, string>;
  /**
   * Stored Product.setCode and Product.rarityTier that can match a POS filter.
   * Present only when the request asks for stocked choices.
   */
  stocked?: {
    setCodes: string[];
    rarityTiers: string[];
  };
}

export type ProductSort =
  | "newest"
  | "setCode"
  | "rarityTier"
  | "priceAsc"
  | "priceDesc";

export interface CartItem {
  variantId: string;
  productId: string;
  name: string;
  imageUrl: string | null;
  condition: string;
  isFoil: boolean;
  /** 用來判斷購物車要不要顯示品相。舊資料可能沒有這欄。 */
  productType?: string;
  price: number;
  quantity: number;
  stock: number;
  sku: string;
  isPreorder?: boolean;
  designatedSale?: boolean;
}

export interface TournamentItem {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  format: string;
  maxPlayers: number;
  entryFee: number;
  prizePool: string | null;
  location: string;
  startsAt: string;
  registrationDeadline: string;
  status: string;
  registeredCount: number;
}

/** Body of a tournament signup. The route identifies the event by slug. */
export interface RegistrationInput {
  playerName: string;
  email: string;
  phone: string;
}
