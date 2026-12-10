import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BriefReady: turn a vague request into an honest brief",
  description:
    "Paste a client's project request. BriefReady separates what was confirmed from what is unclear or missing, quotes the original words, and drafts a brief and client questions.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
