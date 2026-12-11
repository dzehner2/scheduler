import type { Metadata } from "next";
import BookPage, { bookPageTitle } from "@/components/BookPage";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ days?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: await bookPageTitle(null, (await params).slug) };
}

export default async function RootLinkPage({ params, searchParams }: Props) {
  return <BookPage handle={null} slug={(await params).slug} days={(await searchParams).days} />;
}
