import type { Metadata } from "next";
import { PreorderList } from "@/components/account/preorder-views";

export const metadata: Metadata = {
  title: "我的預購",
};

export default function AccountPreordersPage() {
  return <PreorderList />;
}
