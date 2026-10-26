import { Inter, Playfair_Display } from "next/font/google";

// Shared by the French, English and admin root layouts.
export const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

export const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});
