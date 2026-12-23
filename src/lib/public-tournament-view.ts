import { cache } from "react";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { customerPrefill, isCustomerAccount, isStaffAccount } from "@/lib/customer-prefill";
import {
  SIGNUP_COOKIE,
  listPublicTournaments,
  listRegistrationRosters,
  parseSignupCookie,
  viewerOwnedSlugs,
  viewerRegisteredSlugs,
} from "@/lib/tournament-registrations";

/** Storefront tournament cards: names only, plus whether this visitor already signed up. */
export const loadPublicTournamentView = cache(async () => {
  const [tournaments, rosters, session, cookieStore] = await Promise.all([
    listPublicTournaments(),
    listRegistrationRosters(),
    auth(),
    cookies(),
  ]);
  const namesBySlug = new Map(
    rosters.map((roster) => [roster.slug, roster.registrations.map((row) => row.playerName)]),
  );
  const staff = isStaffAccount(session?.user);
  const prefill = customerPrefill(session?.user);
  const accountUserId = staff ? null : (session?.user?.id ?? null);
  const accountEmail = prefill.email;
  // Staff register walk-in players here, so their own account never counts as "already signed up".
  const registeredSlugs = staff
    ? new Set<string>()
    : viewerRegisteredSlugs(rosters, {
        email: accountEmail,
        userId: accountUserId,
        signedSlugs: parseSignupCookie(cookieStore.get(SIGNUP_COOKIE)?.value),
      });
  const ownedSlugs =
    accountUserId && accountEmail
      ? viewerOwnedSlugs(rosters, { email: accountEmail, userId: accountUserId })
      : new Set<string>();
  return {
    tournaments,
    namesBySlug,
    registeredSlugs,
    ownedSlugs,
    accountEmail,
    accountName: prefill.name,
    isAdmin: session?.user?.role === "ADMIN",
    isMember: isCustomerAccount(session?.user),
    isStaff: staff,
  };
});
