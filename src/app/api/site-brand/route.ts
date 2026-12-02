import { NextResponse } from "next/server";
import { getSiteBrand } from "@/lib/site-brand";

export async function GET() {
  return NextResponse.json({ brand: await getSiteBrand() });
}
