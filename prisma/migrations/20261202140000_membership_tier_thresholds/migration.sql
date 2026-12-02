-- Membership tier spend thresholds (金卡 / 黑卡 / 鑽石卡).
-- Additive only. Do not apply this migration to production, preview, or any
-- other live database until the PM says Boss accepted. This pull request does
-- not run it, and it does not insert any HKD amounts.

CREATE TABLE "MembershipTierSettings" (
    "id" TEXT NOT NULL,
    "goldHkd" DOUBLE PRECISION,
    "blackHkd" DOUBLE PRECISION,
    "diamondHkd" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipTierSettings_pkey" PRIMARY KEY ("id")
);
