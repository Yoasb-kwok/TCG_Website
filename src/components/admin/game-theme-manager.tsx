"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Eye, EyeOff, Pencil, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MAX_PINNED_GAMES,
  PINNED_LIMIT_MESSAGE,
  gameThemeHref,
  parseStorefrontGames,
  pinnedGameThemes,
  shopGameThemes,
  type StorefrontGameTheme,
} from "@/lib/storefront-games";
import { cn } from "@/lib/utils";

const EMPTY_DRAFT: StorefrontGameTheme = {
  slug: "",
  label: "",
  subtitle: "",
  href: "",
  visible: true,
  pinned: false,
  showTypeLinks: false,
};

function suggestedSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function PlacementBadge({ game }: { game: StorefrontGameTheme }) {
  const [text, tone] = !game.visible
    ? ["隱藏", "bg-muted text-muted-foreground"]
    : game.pinned
      ? ["導覽列", "bg-pink-500/15 text-pink-600 dark:text-pink-400"]
      : ["商品選單", "bg-green-500/15 text-green-600 dark:text-green-400"];
  return <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs", tone)}>{text}</span>;
}

export function GameThemeManager() {
  const router = useRouter();
  const [games, setGames] = useState<StorefrontGameTheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storageReady, setStorageReady] = useState(true);
  const [persisted, setPersisted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<StorefrontGameTheme>(EMPTY_DRAFT);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/admin/storefront-games", { cache: "no-store" });
        const data = (await res.json()) as {
          games?: StorefrontGameTheme[];
          persisted?: boolean;
          storageReady?: boolean;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "未能讀取遊戲主題");
        if (cancelled) return;
        setGames(data.games ?? []);
        setPersisted(Boolean(data.persisted));
        setStorageReady(data.storageReady !== false);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "未能讀取遊戲主題");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const pinnedCount = pinnedGameThemes(games).length;
  const shopGames = shopGameThemes(games);

  async function commit(next: StorefrontGameTheme[], success: string): Promise<boolean> {
    setMessage(null);
    const parsed = parseStorefrontGames(next);
    if (!parsed.ok) {
      setError(parsed.error);
      return false;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/storefront-games", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ games: parsed.games }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        games?: StorefrontGameTheme[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "儲存失敗");
      setGames(data.games ?? parsed.games);
      setPersisted(true);
      setMessage(success);
      router.refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存失敗");
      return false;
    } finally {
      setSaving(false);
    }
  }

  function replace(slug: string, patch: Partial<StorefrontGameTheme>) {
    return games.map((game) => (game.slug === slug ? { ...game, ...patch } : game));
  }

  function togglePinned(game: StorefrontGameTheme) {
    if (game.pinned) {
      void commit(replace(game.slug, { pinned: false }), `「${game.label}」已移到「商品」選單`);
      return;
    }
    if (pinnedCount >= MAX_PINNED_GAMES) {
      setMessage(null);
      setError(PINNED_LIMIT_MESSAGE);
      return;
    }
    void commit(
      replace(game.slug, { pinned: true, visible: true }),
      `「${game.label}」已置頂到導覽列`,
    );
  }

  function toggleVisible(game: StorefrontGameTheme) {
    if (game.visible) {
      void commit(replace(game.slug, { visible: false, pinned: false }), `「${game.label}」已在前台隱藏`);
    } else {
      void commit(replace(game.slug, { visible: true }), `「${game.label}」已在前台「商品」選單顯示`);
    }
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= games.length) return;
    const next = [...games];
    [next[index], next[target]] = [next[target], next[index]];
    void commit(next, "排序已更新");
  }

  function remove(game: StorefrontGameTheme) {
    if (!window.confirm(`確定刪除遊戲主題「${game.label}」（代碼 ${game.slug}）？前台導覽列及「商品」選單會一併移除，商品資料不受影響。`)) {
      return;
    }
    void commit(
      games.filter((row) => row.slug !== game.slug),
      `已刪除「${game.label}」`,
    );
    if (editingSlug === game.slug) closeForm();
  }

  function openAdd() {
    setEditingSlug(null);
    setDraft(EMPTY_DRAFT);
    setFormOpen(true);
    setError(null);
    setMessage(null);
  }

  function openEdit(game: StorefrontGameTheme) {
    setEditingSlug(game.slug);
    setDraft(game);
    setFormOpen(true);
    setError(null);
    setMessage(null);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingSlug(null);
    setDraft(EMPTY_DRAFT);
  }

  async function submitForm(event: React.FormEvent) {
    event.preventDefault();
    const row: StorefrontGameTheme = {
      ...draft,
      slug: (draft.slug || suggestedSlug(draft.label)).trim().toLowerCase(),
      pinned: draft.pinned && draft.visible,
    };
    const wasPinned = editingSlug ? games.find((game) => game.slug === editingSlug)?.pinned : false;
    if (row.pinned && !wasPinned && pinnedCount >= MAX_PINNED_GAMES) {
      setMessage(null);
      setError(PINNED_LIMIT_MESSAGE);
      return;
    }
    const next = editingSlug
      ? games.map((game) => (game.slug === editingSlug ? row : game))
      : [...games, row];
    const ok = await commit(next, editingSlug ? `已更新「${row.label}」` : `已新增「${row.label}」`);
    if (ok) closeForm();
  }

  if (loading) return <p className="text-sm text-muted-foreground">載入遊戲主題…</p>;

  return (
    <div className="space-y-6">
      {!storageReady ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
          未設定資料庫，前台使用預設遊戲列表，暫時無法儲存。
        </p>
      ) : !persisted ? (
        <p className="text-sm text-muted-foreground">目前使用預設列表（只有寶可夢置頂）。第一次儲存後即以這裡的設定為準。</p>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-4" aria-label="導覽列預覽">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">導覽列預覽</h2>
          <p className="text-xs text-muted-foreground" data-testid="pinned-count">
            已置頂 {pinnedCount} / {MAX_PINNED_GAMES}（可留空）
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg bg-[#0f2139] px-4 py-3 text-sm font-medium text-white">
          {pinnedGameThemes(games).map((game) => (
            <span key={game.slug}>{game.label}</span>
          ))}
          <span>
            商品
            {shopGames.length > 0 ? (
              <span className="ml-1 text-xs font-normal text-white/70">▾ {shopGames.map((game) => game.label).join("、")}</span>
            ) : null}
          </span>
          <span className="text-white/60">最新預訂 · 會員計劃 · 活動消息 · 卡牌服務</span>
        </div>
      </section>

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-400">
          {message}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="button" onClick={openAdd} disabled={saving || !storageReady}>
          <Plus className="mr-1 h-4 w-4" />
          新增遊戲主題
        </Button>
      </div>

      {formOpen ? (
        <form
          onSubmit={submitForm}
          aria-label={editingSlug ? "編輯遊戲主題" : "新增遊戲主題"}
          className="grid gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-2"
        >
          <h2 className="text-base font-semibold md:col-span-2">
            {editingSlug ? `編輯「${games.find((game) => game.slug === editingSlug)?.label ?? editingSlug}」` : "新增遊戲主題"}
          </h2>
          <div className="space-y-1.5">
            <Label htmlFor="game-label">遊戲名稱</Label>
            <Input
              id="game-label"
              value={draft.label}
              onChange={(event) => setDraft({ ...draft, label: event.target.value })}
              placeholder="海賊王"
              maxLength={40}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="game-subtitle">副標題／英文名稱（選填）</Label>
            <Input
              id="game-subtitle"
              value={draft.subtitle}
              onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })}
              placeholder="ONE PIECE Card Game"
              maxLength={60}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="game-slug">代碼</Label>
            <Input
              id="game-slug"
              value={draft.slug}
              onChange={(event) => setDraft({ ...draft, slug: event.target.value })}
              placeholder={suggestedSlug(draft.label) || "one-piece"}
              maxLength={40}
            />
            <p className="text-xs text-muted-foreground">英文小寫、數字及「-」，用於網址 /products?game=代碼。留空會按英文名稱產生。</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="game-href">連結（選填）</Label>
            <Input
              id="game-href"
              value={draft.href}
              onChange={(event) => setDraft({ ...draft, href: event.target.value })}
              placeholder={`/products?game=${draft.slug || suggestedSlug(draft.label) || "代碼"}`}
            />
            <p className="text-xs text-muted-foreground">站內路徑，以 / 開頭。留空即開啟這個遊戲的商品頁。</p>
          </div>
          <fieldset className="space-y-2 md:col-span-2">
            <legend className="sr-only">顯示設定</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.visible}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    visible: event.target.checked,
                    pinned: event.target.checked ? draft.pinned : false,
                  })
                }
              />
              前台顯示
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.pinned}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    pinned: event.target.checked,
                    visible: event.target.checked ? true : draft.visible,
                  })
                }
              />
              置頂到導覽列（最多 {MAX_PINNED_GAMES} 個；未置頂的會放在「商品」選單）
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.showTypeLinks}
                onChange={(event) => setDraft({ ...draft, showTypeLinks: event.target.checked })}
              />
              顯示商品類型下拉（單卡、封盒、補充包、禮盒、配件）
            </label>
          </fieldset>
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit" disabled={saving}>
              {editingSlug ? "儲存變更" : "新增"}
            </Button>
            <Button type="button" variant="outline" onClick={closeForm} disabled={saving}>
              取消
            </Button>
          </div>
        </form>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">排序</th>
              <th className="px-3 py-2">遊戲</th>
              <th className="px-3 py-2">代碼／連結</th>
              <th className="px-3 py-2">位置</th>
              <th className="px-3 py-2 text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {games.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  未有遊戲主題。前台導覽列只顯示「商品」。
                </td>
              </tr>
            ) : null}
            {games.map((game, index) => (
              <tr key={game.slug} className="border-t border-border" data-game-row={game.slug}>
                <td className="px-3 py-2">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                      onClick={() => move(index, -1)}
                      disabled={saving || index === 0}
                      aria-label={`上移「${game.label}」`}
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                      onClick={() => move(index, 1)}
                      disabled={saving || index === games.length - 1}
                      aria-label={`下移「${game.label}」`}
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <p className="font-medium text-foreground">{game.label}</p>
                  {game.subtitle ? <p className="text-xs text-muted-foreground">{game.subtitle}</p> : null}
                  {game.showTypeLinks ? <p className="text-xs text-muted-foreground">含商品類型下拉</p> : null}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  <p>{game.slug}</p>
                  <p className="break-all">{gameThemeHref(game)}</p>
                </td>
                <td className="px-3 py-2">
                  <PlacementBadge game={game} />
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      className={cn(
                        "rounded p-1.5 hover:bg-muted disabled:opacity-40",
                        game.pinned ? "text-pink-500" : "text-muted-foreground",
                      )}
                      onClick={() => togglePinned(game)}
                      disabled={saving || !storageReady}
                      aria-label={game.pinned ? `取消置頂「${game.label}」` : `置頂「${game.label}」到導覽列`}
                      title={game.pinned ? "取消置頂（移到「商品」選單）" : "置頂到導覽列"}
                    >
                      {game.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
                      onClick={() => toggleVisible(game)}
                      disabled={saving || !storageReady}
                      aria-label={game.visible ? `隱藏「${game.label}」` : `顯示「${game.label}」`}
                      title={game.visible ? "在前台隱藏" : "在前台顯示"}
                    >
                      {game.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
                      onClick={() => openEdit(game)}
                      disabled={saving || !storageReady}
                      aria-label={`編輯「${game.label}」`}
                      title="編輯"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="rounded p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-40"
                      onClick={() => remove(game)}
                      disabled={saving || !storageReady}
                      aria-label={`刪除「${game.label}」`}
                      title="刪除"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
