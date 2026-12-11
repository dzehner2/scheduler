import type { Metadata } from "next";
import {
  Abril_Fatface,
  Audiowide,
  Baloo_2,
  Barlow_Semi_Condensed,
  Bricolage_Grotesque,
  Chakra_Petch,
  Courier_Prime,
  Crimson_Pro,
  EB_Garamond,
  Exo_2,
  Fraunces,
  IBM_Plex_Mono,
  Josefin_Sans,
  Kanit,
  Quicksand,
  Space_Mono,
  Varela_Round,
  Bangers,
  Bungee,
  Cinzel_Decorative,
  Creepster,
  Fredoka,
  Luckiest_Guy,
  Monoton,
  Orbitron,
  Pacifico,
  Permanent_Marker,
  Press_Start_2P,
  Righteous,
  Rubik_Mono_One,
  Special_Elite,
  VT323,
  Work_Sans,
} from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { siteVibe } from "@/lib/site";
import "./globals.css";

// Self-hosted at build time: guests' browsers never call Google Fonts.
const display = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-display" });
const lcd = VT323({ weight: "400", subsets: ["latin"], variable: "--font-lcd" });
const body = Work_Sans({ subsets: ["latin"], variable: "--font-body" });
// Vibe heading fonts: only downloaded when a page uses them.
const bangers = Bangers({ weight: "400", subsets: ["latin"], variable: "--font-bangers", preload: false });
const orbitron = Orbitron({ weight: ["700"], subsets: ["latin"], variable: "--font-orbitron", preload: false });
const fredoka = Fredoka({ weight: ["600"], subsets: ["latin"], variable: "--font-fredoka", preload: false });
const pressStart = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-press-start", preload: false });
const monoton = Monoton({ weight: "400", subsets: ["latin"], variable: "--font-monoton", preload: false });
const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], variable: "--font-marker", preload: false });
const typewriter = Special_Elite({ weight: "400", subsets: ["latin"], variable: "--font-typewriter", preload: false });
const creepster = Creepster({ weight: "400", subsets: ["latin"], variable: "--font-creepster", preload: false });
const pacifico = Pacifico({ weight: "400", subsets: ["latin"], variable: "--font-pacifico", preload: false });
const cinzel = Cinzel_Decorative({ weight: ["700"], subsets: ["latin"], variable: "--font-cinzel", preload: false });
const luckiest = Luckiest_Guy({ weight: "400", subsets: ["latin"], variable: "--font-luckiest", preload: false });
const audiowide = Audiowide({ weight: "400", subsets: ["latin"], variable: "--font-audiowide", preload: false });
const righteous = Righteous({ weight: "400", subsets: ["latin"], variable: "--font-righteous", preload: false });
const abril = Abril_Fatface({ weight: "400", subsets: ["latin"], variable: "--font-abril", preload: false });
const rubikMono = Rubik_Mono_One({ weight: "400", subsets: ["latin"], variable: "--font-rubik-mono", preload: false });
// Body fonts, one paired with each vibe (see BODY_FONTS in lib/vibeKit.ts).
const bBricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--b-bricolage" });
const bBarlow = Barlow_Semi_Condensed({ weight: ["400", "600", "700"], subsets: ["latin"], variable: "--b-barlow", preload: false });
const bBaloo = Baloo_2({ subsets: ["latin"], variable: "--b-baloo", preload: false });
const bChakra = Chakra_Petch({ weight: ["400", "600", "700"], subsets: ["latin"], variable: "--b-chakra", preload: false });
const bFraunces = Fraunces({ subsets: ["latin"], variable: "--b-fraunces", preload: false });
const bExo = Exo_2({ subsets: ["latin"], variable: "--b-exo", preload: false });
const bPlexMono = IBM_Plex_Mono({ weight: ["400", "600", "700"], subsets: ["latin"], variable: "--b-plex-mono", preload: false });
const bCourier = Courier_Prime({ weight: ["400", "700"], subsets: ["latin"], variable: "--b-courier", preload: false });
const bCrimson = Crimson_Pro({ subsets: ["latin"], variable: "--b-crimson", preload: false });
const bJosefin = Josefin_Sans({ subsets: ["latin"], variable: "--b-josefin", preload: false });
const bGaramond = EB_Garamond({ subsets: ["latin"], variable: "--b-garamond", preload: false });
const bKanit = Kanit({ weight: ["400", "600", "700"], subsets: ["latin"], variable: "--b-kanit", preload: false });
const bQuicksand = Quicksand({ subsets: ["latin"], variable: "--b-quicksand", preload: false });
const bVarela = Varela_Round({ weight: "400", subsets: ["latin"], variable: "--b-varela", preload: false });
const bSpaceMono = Space_Mono({ weight: ["400", "700"], subsets: ["latin"], variable: "--b-space-mono", preload: false });

export const metadata: Metadata = {
  title: "Landline",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const vibe = await siteVibe();
  const fonts = [
    display, lcd, body, bangers, orbitron, fredoka, pressStart, monoton, marker, typewriter,
    creepster, pacifico, cinzel, luckiest, audiowide, righteous, rubikMono, abril,
    bBricolage, bBarlow, bBaloo, bChakra, bFraunces, bExo, bPlexMono, bCourier, bCrimson, bJosefin,
    bGaramond, bKanit, bQuicksand, bVarela, bSpaceMono,
  ]
    .map((f) => f.variable)
    .join(" ");
  return (
    <html lang="en" className={fonts}>
      <body className={vibe.className} style={vibe.style as React.CSSProperties}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
