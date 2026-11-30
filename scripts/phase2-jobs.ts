/**
 * Phase 2 maintenance: cancel unpaid transfers (24h), close the 14-day balance
 * window, forfeit silent pre-orders (30 days), and expire unused points at
 * 31 Dec 23:59:59.999 Asia/Hong_Kong.
 *
 * Do not run this against production, preview, or any other live database
 * until the PM says Boss accepted and the phase 2 migration has been applied
 * on purpose. Tests do not execute this file.
 *
 *   npx tsx scripts/phase2-jobs.ts
 *
 * The same work is exposed at GET/POST /api/cron/phase2 when CRON_SECRET is set.
 * Suggested schedules (UTC): hourly `0 * * * *`, and 31 Dec 15:59 UTC
 * (`59 15 31 12 *`) which is 23:59 in Hong Kong. The hourly run is enough,
 * because expiry is idempotent once the year-end cutoff has passed.
 */
import { runPhase2Maintenance } from "../src/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "../src/lib/prisma";

async function main() {
  if (!isDatabaseConfigured()) {
    console.error("DATABASE_URL is not set. Refusing to run.");
    process.exit(1);
  }
  const result = await runPhase2Maintenance(getPrisma(), new Date());
  console.log(JSON.stringify(result));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "phase2 job failed");
  process.exit(1);
});
