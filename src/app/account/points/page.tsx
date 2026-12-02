import type { Metadata } from "next";
import { PointsPanel } from "@/components/account/points-panel";
import { membershipPointsOpen } from "@/lib/phase2/points";

export const metadata: Metadata = {
  title: "會員積分",
};

export default function AccountPointsPage() {
  return <PointsPanel open={membershipPointsOpen()} />;
}
