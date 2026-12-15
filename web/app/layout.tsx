import type { Metadata, Viewport } from "next";
import "./globals.css";

const SITE = "https://ptype.app";
const DESCRIPTION =
  "ptype builds AI software that runs on hardware you own. proto Engine is a desktop console for a group of agents: it reads the project, makes the change, and says what it could not verify.";

export const metadata: Metadata = {
  title: "ptype AI",
  description: "ptype builds AI software that runs on hardware you own. proto Engine is a desktop console for a group of agents.",
  metadataBase: new URL(SITE),
  applicationName: "ptype",
  alternates: { canonical: "/" },
  keywords: [
    "local-first",
    "AI agent",
    "AI console",
    "developer tools",
    "Ollama",
    "Anthropic",
    "MCP",
    "privacy",
    "offline AI",
  ],
  openGraph: {
    title: "ptype AI",
    description: "ptype builds AI software that runs on hardware you own. proto Engine is a desktop console for a group of agents.",
    url: SITE,
    siteName: "ptype",
    type: "website",
    images: [
      { url: "/og.png", width: 1200, height: 630, alt: "ptype AI, a local-first company" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ptype AI",
    description: "ptype builds AI software that runs on hardware you own. proto Engine is a desktop console for a group of agents.",
    images: ["/og.png"],
  },
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-96.png", type: "image/png", sizes: "96x96" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1012" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}" +
              "try{document.documentElement.classList.add('js');setTimeout(function(){if(!window.__ptypeAnim)document.documentElement.classList.remove('js')},2600)}catch(e){}",
          }}
        />
      </head>
      <body>
        <a className="skip" href="#top">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
