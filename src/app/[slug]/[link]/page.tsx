import type { Metadata } from "next";
import BookPage, { bookPageTitle } from "@/components/BookPage";

export const dynamic = "force-dynamic";

// /handle/link: a booking link belonging to a Landline user.
type Props = { params: Promise<{ slug: string; link: string }>; searchParams: Promise<{ days?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  return { title: await bookPageTitle(p.slug, p.link) };
}

export default async function UserLinkPage({ params, searchParams }: Props) {
  const p = await params;
  return <BookPage handle={p.slug} slug={p.link} days={(await searchParams).days} />;
}
