import type { Metadata } from "next";
import { PreorderDetail } from "@/components/account/preorder-views";

export const metadata: Metadata = {
  title: "預購訂單",
};

export default async function AccountPreorderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PreorderDetail orderId={id} />;
}
