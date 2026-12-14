import type { Metadata } from "next";
import BookPage, { bookPageTitle } from "@/components/BookPage";
import LandingView from "@/components/LandingView";
import { landingAt } from "@/lib/landing";

export const dynamic = "force-dynamic";

// /handle/link: a booking link (or landing page) belonging to a Landline user.
type Props = { params: Promise<{ slug: string; link: string }>; searchParams: Promise<{ days?: string | string[]; lp?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  const page = await landingAt(p.slug, p.link);
  return { title: page ? page.title : await bookPageTitle(p.slug, p.link) };
}

export default async function UserLinkPage({ params, searchParams }: Props) {
  const p = await params;
  const sp = await searchParams;
  if (await landingAt(p.slug, p.link)) return <LandingView handle={p.slug} slug={p.link} />;
  return <BookPage handle={p.slug} slug={p.link} days={sp.days} lp={sp.lp} />;
}
