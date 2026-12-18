import type { Metadata, Viewport } from "next";

// Every page is plain HTML in public/: Next only copies it into out/.
export const metadata: Metadata = {
  title: "ptype",
  description: "ptype makes Whir, an open source Mac terminal your agents can drive.",
  metadataBase: new URL("https://ptype.app"),
  applicationName: "ptype",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#10120f" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/assets/pages.css" />
        <link rel="stylesheet" href="/assets/nav.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
