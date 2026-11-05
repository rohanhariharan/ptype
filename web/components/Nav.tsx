import ThemeToggle from "./ThemeToggle";
import PtypeMark from "./PtypeMark";

const LINKS: [string, string][] = [
  ["/typecode", "Typecode"],
  ["/autonomy", "Autonomy"],
  ["/pricing", "Pricing"],
  ["/docs", "Docs"],
  ["/jobs", "Jobs"],
];

const MINIMAL: [string, string][] = [
  ["/docs", "Docs"],
  ["/foragents", "For agents"],
];

export default function Nav({ minimal = false }: { minimal?: boolean }) {
  const links = minimal ? MINIMAL : LINKS;

  return (
    <header className="sitebar">
      <nav className="sitebar-inner" aria-label="Primary">
        <a className="sitebrand" href="/" aria-label="ptype home">
          <PtypeMark className="mark" />
        </a>

        <div className="sitenav">
          {links.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </div>

        <ThemeToggle />
      </nav>
    </header>
  );
}
