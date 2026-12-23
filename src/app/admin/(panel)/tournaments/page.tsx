"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatDate, formatPrice } from "@/lib/format";
import { STAFF_BOARD_LINKS } from "@/lib/tournament-board";
import { splitTournamentsBySchedule } from "@/lib/tournament-schedule";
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
  format: string;
  maxPlayers: number;
  entryFee: number;
  location: string;
  startsAt: string;
  status: string;
  _count: { registrations: number };
  registrations: Registration[];
}

export default function AdminTournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    title: "",
    format: "Standard",
    maxPlayers: "32",
    entryFee: "80",
    location: "門市",
    startsAt: "",
    registrationDeadline: "",
    prizePool: "",
  });

  const load = async () => {
    const res = await fetch("/api/admin/tournaments");
    const data = (await res.json()) as { tournaments: Tournament[] };
    setTournaments(data.tournaments ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const createTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/tournaments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        maxPlayers: Number(form.maxPlayers),
        entryFee: Number(form.entryFee),
      }),
    });
    if (res.ok) {
      setShowForm(false);
      load();
    }
  };

  const { upcoming, past } = splitTournamentsBySchedule(tournaments);
  const renderTournament = (t: Tournament) => (
    <TournamentRow
      key={t.id}
      t={t}
      open={expanded === t.id}
      onToggle={() => setExpanded(expanded === t.id ? null : t.id)}
    />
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
            onClick={() => setShowForm(!showForm)}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {showForm ? "取消" : "新增賽事"}
          </Button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={createTournament}
          className="mt-6 grid gap-4 rounded-xl border border-border bg-card p-6 sm:grid-cols-2"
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
              value={form.maxPlayers}
              onChange={(e) => setForm({ ...form, maxPlayers: e.target.value })}
              className="mt-1 border-border bg-white text-gray-900"
            />
          </div>
          <div>
            <Label>報名費 (HKD)</Label>
            <Input
              type="number"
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
              onChange={(e) =>
                setForm({ ...form, registrationDeadline: e.target.value })
              }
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
          <Button type="submit" className="sm:col-span-2 bg-primary text-primary-foreground">
            建立賽事
          </Button>
        </form>
      )}

      {tournaments.length === 0 ? (
        <p className="mt-8 py-12 text-center text-muted-foreground/80">
          尚無賽事，點擊「新增賽事」建立
        </p>
      ) : (
        [
          { key: "upcoming", label: "即將舉行", list: upcoming, empty: "暫無即將舉行嘅賽事" },
          { key: "past", label: "過往賽事", list: past, empty: "暫無過往賽事" },
        ].map((section) => (
          <section key={section.key} aria-labelledby={`tournaments-${section.key}`} className="mt-8">
            <h2
              id={`tournaments-${section.key}`}
              className="flex items-baseline gap-2 text-lg font-bold text-foreground"
            >
              {section.label}
              <span className="text-sm font-medium text-muted-foreground">
                {section.list.length}
              </span>
            </h2>
            <div className="mt-3 space-y-4">
              {section.list.map(renderTournament)}
              {section.list.length === 0 && (
                <p className="rounded-xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground/80">
                  {section.empty}
                </p>
              )}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function TournamentRow({
  t,
  open,
  onToggle,
}: {
  t: Tournament;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 p-5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="min-w-0 flex-1 text-left"
        >
          <p className="font-semibold text-foreground">{t.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(t.startsAt)} · {t.location} · {t.format}
          </p>
        </button>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-sm font-medium text-pink-400">
              {t._count.registrations} / {t.maxPlayers} 人
            </p>
            <p className="text-xs text-muted-foreground/80">
              {t.entryFee > 0 ? formatPrice(t.entryFee) : "免費"}
            </p>
          </div>
        </div>
      </div>

      {open && (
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
                    <td className="py-2 text-muted-foreground">
                      {formatDate(r.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
