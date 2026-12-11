/**
 * Short, famous lines from 80s movies and early web cartoons, credited, each with an official YouTube
 * clip (verified embeddable via YouTube oEmbed). Clips load only when a
 * visitor presses PLAY, through YouTube's privacy-enhanced (no-cookie) player.
 */
export interface Quote {
  line: string;
  source: string;
  clip: { id: string; title: string; channel: string };
}

/**
 * Shown only when a guest checks out on a subscription payment link (auto pay). Not in the rotation.
 * From Ronco's own channel: the classic Ron Popeil spots on YouTube are all fan uploads.
 */
export const AUTOPAY_QUOTE: Quote = {
  line: "Set it and forget it!",
  source: "Ron Popeil, Ronco Showtime Rotisserie",
  clip: { id: "YcXaZY7dZRk", title: "Ronco Showtime Rotisserie 6000 Platinum Series", channel: "Ronco" },
};

export const QUOTES: Quote[] = [
  {
    line: "E.T. phone home.",
    source: "E.T. the Extra-Terrestrial (1982)",
    clip: { id: "6xZif3WmG7I", title: "E.T. Phone Home - E.T.: The Extra-Terrestrial (4/10) Movie CLIP (1982) HD", channel: "Movieclips" },
  },
  {
    line: "Who you gonna call?",
    source: "Ghostbusters (1984)",
    clip: { id: "Fe93CLbHjxQ", title: "Ray Parker Jr. - Ghostbusters (Official HD Video)", channel: "RayParkerJuniorVEVO" },
  },
  {
    line: "Roads? Where we're going, we don't need roads.",
    source: "Back to the Future (1985)",
    clip: { id: "fCjsUxbNmIs", title: "Back to the Future Part 2 (1/12) Movie CLIP - We Don't Need Roads (1989) HD", channel: "Movieclips" },
  },
  {
    line: "Life moves pretty fast. If you don't stop and look around once in a while, you could miss it.",
    source: "Ferris Bueller's Day Off (1986)",
    clip: { id: "UadgsrNyDCE", title: "Ferris Bueller's Day Off #4 Movie CLIP - Life Moves Pretty Fast (1986) HD", channel: "MovieclipsPROMO" },
  },
  {
    line: "Wax on, wax off.",
    source: "The Karate Kid (1984)",
    clip: { id: "-P11Bcpyw4g", title: "The Karate Kid (1984) - Wax On, Wax Off Scene", channel: "Movieclips" },
  },
  {
    line: "Nobody puts Baby in a corner.",
    source: "Dirty Dancing (1987)",
    clip: { id: "ypKSbnYOrwE", title: "Nobody Puts Baby in a Corner - Dirty Dancing (11/12) Movie CLIP (1987) HD", channel: "Movieclips" },
  },
  {
    line: "I'll be back.",
    source: "The Terminator (1984)",
    clip: { id: "nqWCUWNn5As", title: "Terminator (1984) | I'll Be Back", channel: "Amazon MGM Studios" },
  },
  {
    line: "Great Scott!",
    source: "Back to the Future (1985)",
    clip: { id: "BDuZqYeNiOA", title: "Back to the Future (1985) - 1.21 Gigawatts Scene", channel: "Movieclips" },
  },
  {
    line: "Burninating the countryside! Burninating the peasants!",
    source: "Homestar Runner, Strong Bad Email #58: dragon",
    clip: { id: "90X5NJleYJQ", title: "Strong Bad Email #58 - Dragon", channel: "homestarrunnerdotcom" },
  },
  {
    line: "The system is down! The system is down!",
    source: "Homestar Runner, The System Is Down",
    clip: { id: "q1F4W8-DqjE", title: "The System Is Down", channel: "homestarrunnerdotcom" },
  },
];

/** YouTube video IDs are 11 characters of letters, digits, - and _. */
export const isVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);
