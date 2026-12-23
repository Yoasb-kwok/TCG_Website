"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatDate, formatPrice } from "@/lib/format";
import { STAFF_BOARD_LINKS } from "@/lib/tournament-board";
import {
  hkLocalInputToIso,
  isoToHkLocalInput,
  splitTournamentsByTime,
  tournamentGameLabel,
  tournamentGameOptions,
} from "@/lib/admin-tournaments";
import type { StorefrontGameTheme } from "@/lib/storefront-games";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface Registration {
  id: string;
  playerName: string;
  email: string | null;
  phone: string | null;
  createdAt: string;
}

interface Tournament {
  id: string;
  title: string;
  slug?: string;
  description?: string | null;
  game?: string | null;
  format: string;
  maxPlayers: number;
  entryFee: number;
  prizePool?: string | null;
  location: string;
  startsAt: string;
  registrationDeadline?: string;
  status: string;
  _count: { registrations: number };
  registrations: Registration[];
}

const STATUS_OPTIONS = [
  { value: "OPEN", label: "接受報名" },
  { value: "FULL", label: "已滿" },
  { value: "IN_PROGRESS", label: "進行中" },
  { value: "COMPLETED", label: "已完結" },
  { value: "CANCELLED", label: "已取消" },
  { value: "DRAFT", label: "草稿" },
];

const STATUS_BADGES: Record<string, string> = {
  DRAFT: "草稿",
  IN_PROGRESS: "進行中",
  COMPLETED: "已完結",
  CANCELLED: "已取消",
};

const SELECT_CLASS =
  "mt-1 h-8 w-full rounded-lg border border-border bg-white px-2.5 text-sm text-gray-900 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

const EMPTY_FORM = {
  title: "",
  game: "",
  format: "Standard",
  maxPlayers: "32",
  entryFee: "80",
  location: "門市",
  startsAt: "",
  registrationDeadline: "",
  prizePool: "",
  status: "OPEN",
};

type TournamentForm = typeof EMPTY_FORM;

function formFromTournament(t: Tournament): TournamentForm {
  return {
    title: t.title,
    game: t.game ?? "",
    format: t.format,
    maxPlayers: String(t.maxPlayers),
    entryFee: String(t.entryFee),
    location: t.location,
    startsAt: isoToHkLocalInput(t.startsAt),
    registrationDeadline: isoToHkLocalInput(t.registrationDeadline),
    prizePool: t.prizePool ?? "",
    status: t.status,
  };
}

type Editor = { mode: "create" } | { mode: "edit"; id: string } | null;

export default function AdminTournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [games, setGames] = useState<StorefrontGameTheme[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [form, setForm] = useState<TournamentForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const fetchTournaments = async () => {
    const res = await fetch("/api/admin/tournaments");
    const data = (await res.json()) as { tournaments?: Tournament[] };
    return data.tournaments ?? [];
  };

  const load = async () => {
    setTournaments(await fetchTournaments());
    setLoaded(true);
  };

  useEffect(() => {
    fetchTournaments().then((rows) => {
      setTournaments(rows);
      setLoaded(true);
    });
    fetch("/api/admin/storefront-games")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { games?: StorefrontGameTheme[] } | null) => setGames(data?.games ?? []))
      .catch(() => setGames([]));
  }, []);

  const { upcoming, past } = useMemo(() => splitTournamentsByTime(tournaments), [tournaments]);

  const openCreate = () => {
    if (editor?.mode === "create") {
      setEditor(null);
      return;
    }
    setForm(EMPTY_FORM);
    setFormError(null);
    setEditor({ mode: "create" });
  };

  const openEdit = (t: Tournament) => {
    setForm(formFromTournament(t));
    setFormError(null);
    setEditor({ mode: "edit", id: t.id });
  };

  const closeEditor = () => {
    setEditor(null);
    setFormError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const startsAt = hkLocalInputToIso(form.startsAt);
    const registrationDeadline = hkLocalInputToIso(form.registrationDeadline);
    if (!startsAt || !registrationDeadline) {
      setFormError("請輸入比賽時間及報名截止時間");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch(
        editor.mode === "edit"
          ? `/api/admin/tournaments/${encodeURIComponent(editor.id)}`
          : "/api/admin/tournaments",
        {
          method: editor.mode === "edit" ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            game: form.game || null,
            maxPlayers: Number(form.maxPlayers),
            entryFee: Number(form.entryFee),
            startsAt,
            registrationDeadline,
          }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setFormError(data?.error ?? "儲存失敗，請稍後再試");
        return;
      }
      setEditor(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (t: Tournament) => {
    const count = t._count.registrations;
    const warning =
      count > 0
        ? `確定刪除賽事「${t.title}」？\n此賽事已有 ${count} 個報名，報名名單會一併刪除，無法復原。`
        : `確定刪除賽事「${t.title}」？刪除後無法復原。`;
    if (!window.confirm(warning)) return;
    setDeletingId(t.id);
    setListError(null);
    try {
      const res = await fetch(`/api/admin/tournaments/${encodeURIComponent(t.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setListError(data?.error ?? "刪除失敗，請稍後再試");
        return;
      }
      if (expanded === t.id) setExpanded(null);
      if (editor?.mode === "edit" && editor.id === t.id) setEditor(null);
      await load();
    } finally {
      setDeletingId(null);
    }
  };

  const gameOptions = tournamentGameOptions(games, form.game);

  const renderForm = (mode: "create" | "edit") => (
    <form
      onSubmit={submit}
      className={cn(
        "grid gap-4 sm:grid-cols-2",
        mode === "create" ? "mt-6 rounded-xl border border-border bg-card p-6" : "",
      )}
    >
      <div className="sm:col-span-2">
        <Label>賽事名稱</Label>
        <Input
          required
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      <div>
        <Label htmlFor={`tournament-game-${mode}`}>遊戲類型</Label>
        <select
          id={`tournament-game-${mode}`}
          value={form.game}
          onChange={(e) => setForm({ ...form, game: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">未指定</option>
          {gameOptions.map((option) => (
            <option key={option.slug} value={option.slug}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-muted-foreground">
          選項來自「
          <Link href="/admin/games" className="underline underline-offset-2">
            遊戲主題
          </Link>
          」中顯示的遊戲。
        </p>
      </div>
      <div>
        <Label>賽制</Label>
        <Input
          value={form.format}
          onChange={(e) => setForm({ ...form, format: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      <div>
        <Label>名額</Label>
        <Input
          type="number"
          min={1}
          value={form.maxPlayers}
          onChange={(e) => setForm({ ...form, maxPlayers: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      <div>
        <Label>報名費 (HKD)</Label>
        <Input
          type="number"
          min={0}
          value={form.entryFee}
          onChange={(e) => setForm({ ...form, entryFee: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      <div>
        <Label>地點</Label>
        <Input
          value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      {mode === "edit" ? (
        <div>
          <Label htmlFor="tournament-status">狀態</Label>
          <select
            id="tournament-status"
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
            className={SELECT_CLASS}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div>
        <Label>比賽時間</Label>
        <Input
          type="datetime-local"
          required
          value={form.startsAt}
          onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      <div>
        <Label>報名截止</Label>
        <Input
          type="datetime-local"
          required
          value={form.registrationDeadline}
          onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      <div className="sm:col-span-2">
        <Label>獎品（選填）</Label>
        <Input
          value={form.prizePool}
          onChange={(e) => setForm({ ...form, prizePool: e.target.value })}
          className="mt-1 border-border bg-white text-gray-900"
        />
      </div>
      {formError ? (
        <p className="text-sm text-destructive sm:col-span-2" role="alert">
          {formError}
        </p>
      ) : null}
      {mode === "create" ? (
        <Button
          type="submit"
          disabled={saving}
          className="sm:col-span-2 bg-primary text-primary-foreground"
        >
          {saving ? "建立中…" : "建立賽事"}
        </Button>
      ) : (
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={saving} className="bg-primary text-primary-foreground">
            {saving ? "儲存中…" : "儲存變更"}
          </Button>
          <Button type="button" variant="outline" onClick={closeEditor} disabled={saving}>
            取消
          </Button>
        </div>
      )}
    </form>
  );

  const renderRow = (t: Tournament) => {
    const editing = editor?.mode === "edit" && editor.id === t.id;
    const gameLabel = tournamentGameLabel(games, t.game);
    const statusBadge = STATUS_BADGES[t.status];
    return (
      <div key={t.id} className="rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setExpanded(expanded === t.id ? null : t.id)}
            aria-expanded={expanded === t.id}
            className="min-w-0 flex-1 text-left"
          >
            <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
              <span>{t.title}</span>
              {gameLabel ? (
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {gameLabel}
                </span>
              ) : null}
              {statusBadge ? (
                <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-medium text-foreground/70">
                  {statusBadge}
                </span>
              ) : null}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatDate(t.startsAt)} · {t.location} · {t.format}
            </p>
          </button>
          <div className="flex items-center justify-between gap-4 sm:justify-end">
            <div className="text-right">
              <p className="text-sm font-medium text-pink-400">
                {t._count.registrations} / {t.maxPlayers} 人
              </p>
              <p className="text-xs text-muted-foreground/80">
                {t.entryFee > 0 ? formatPrice(t.entryFee) : "免費"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => (editing ? closeEditor() : openEdit(t))}
              >
                {editing ? "取消編輯" : "編輯"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deletingId === t.id}
                onClick={() => remove(t)}
              >
                {deletingId === t.id ? "刪除中…" : "刪除"}
              </Button>
            </div>
          </div>
        </div>

        {editing && (
          <div className="border-t border-border p-5">
            <p className="mb-4 text-sm font-semibold">編輯賽事</p>
            {renderForm("edit")}
          </div>
        )}

        {expanded === t.id && (
          <div className="border-t border-border px-5 pb-5">
            {t.registrations.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground/80">暫無報名</p>
            ) : (
              <table className="mt-4 w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-2">選手</th>
                    <th className="pb-2">電郵</th>
                    <th className="pb-2">電話</th>
                    <th className="pb-2">報名時間</th>
                  </tr>
                </thead>
                <tbody>
                  {t.registrations.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="py-2 text-foreground">{r.playerName}</td>
                      <td className="py-2 text-muted-foreground">{r.email ?? "—"}</td>
                      <td className="py-2 text-muted-foreground">{r.phone ?? "—"}</td>
                      <td className="py-2 text-muted-foreground">{formatDate(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSection = (title: string, rows: Tournament[], empty: string) => (
    <section className="mt-8">
      <h2 className="flex items-baseline gap-2 text-lg font-semibold">
        {title}
        <span className="text-sm font-normal text-muted-foreground">{rows.length} 場</span>
      </h2>
      <div className="mt-3 space-y-4">
        {rows.map(renderRow)}
        {rows.length === 0 && (
          <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground/80">
            {empty}
          </p>
        )}
      </div>
    </section>
  );

  return (
    <div className="p-6 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">店賽報名</h1>
          <p className="mt-1 text-sm text-muted-foreground">賽事管理同報名名單。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={STAFF_BOARD_LINKS.live.href}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "border-foreground font-semibold",
            )}
          >
            {STAFF_BOARD_LINKS.live.label}
          </Link>
          <Button
            onClick={openCreate}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {editor?.mode === "create" ? "取消" : "新增賽事"}
          </Button>
        </div>
      </div>

      {editor?.mode === "create" && renderForm("create")}

      {listError ? (
        <p className="mt-6 text-sm text-destructive" role="alert">
          {listError}
        </p>
      ) : null}

      {loaded && tournaments.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground/80">尚無賽事，點擊「新增賽事」建立</p>
      ) : (
        <>
          {renderSection("即將舉行", upcoming, "暫無即將舉行的賽事")}
          {renderSection("過往賽事", past, "暫無過往賽事")}
        </>
      )}
    </div>
  );
}
