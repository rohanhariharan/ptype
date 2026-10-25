import type { Metadata } from "next";
import Downloads from "./Downloads";

export const metadata: Metadata = {
  title: "Download Motif · ptype",
  description:
    "Native builds of Motif, the ptype console, for macOS (Apple silicon & Intel), Windows, and Linux. Local-first, no account, no cloud.",
};

export default function Page() {
  return <Downloads />;
}
