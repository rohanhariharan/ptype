import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Tour from "@/components/Tour";

export const metadata: Metadata = {
  title: "Tour · ptype",
  description:
    "Move around the ptype console — projects, live progress and one timeline for every change.",
};

export default function TourPage() {
  return (
    <>
      <Nav />
      <a className="tour-back" href="/" aria-label="Back to ptype">
        ← Back
      </a>
      <main id="top">
        <Tour />
      </main>
    </>
  );
}
