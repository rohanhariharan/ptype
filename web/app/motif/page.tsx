"use client";

import { useEffect } from "react";

/** The old product path. Kept so links written before the rename still land
 *  on the page. Not in the sitemap and not indexed. */
export default function OldProductPath() {
  useEffect(() => {
    window.location.replace("/typecode/");
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        fontFamily: "var(--font-mono)",
        fontSize: 11,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        color: "var(--faint)",
      }}
    >
      <p>
        Moved to <a href="/typecode/">Typecode</a>
      </p>
    </main>
  );
}
