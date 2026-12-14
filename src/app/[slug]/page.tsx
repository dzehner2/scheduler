import type { Metadata } from "next";
import BookPage, { bookPageTitle } from "@/components/BookPage";
import LandingView from "@/components/LandingView";
import { landingAt } from "@/lib/landing";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ days?: string | string[]; lp?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const page = await landingAt(null, slug);
  return { title: page ? page.title : await bookPageTitle(null, slug) };
}

export default async function RootLinkPage({ params, searchParams }: Props) {
  const slug = (await params).slug;
  const sp = await searchParams;
  if (await landingAt(null, slug)) return <LandingView handle={null} slug={slug} />;
  return <BookPage handle={null} slug={slug} days={sp.days} lp={sp.lp} />;
}
