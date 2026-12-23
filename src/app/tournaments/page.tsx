import { homeContainer } from "@/components/home/home-layout";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { loadPublicTournamentView } from "@/lib/public-tournament-view";
import { cancelRegistrationRefusal } from "@/lib/tournament-registrations";

export const metadata = {
  title: "店賽",
};

export default async function TournamentsPage() {
  const { tournaments, namesBySlug, registeredSlugs, ownedSlugs } =
    await loadPublicTournamentView();

  return (
    <div className={`${homeContainer} py-12`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">店賽日程</h1>
          <p className="mt-2 text-muted-foreground">
            報名 Pokémon TCG 店賽 · 標準賽制 · 香港時間
          </p>
        </div>
      </div>

      {tournaments.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">暫無即將舉行的店賽</p>
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {tournaments.map((t) => (
            <TournamentCard
              key={t.id}
              tournament={t}
              playerNames={namesBySlug.get(t.slug) ?? []}
              signedUp={registeredSlugs.has(t.slug)}
              canCancel={
                ownedSlugs.has(t.slug) && cancelRegistrationRefusal(t.status) === null
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
