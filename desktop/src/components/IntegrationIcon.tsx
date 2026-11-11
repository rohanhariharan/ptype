/** A small circular mark for an integration used in a turn. */
export default function IntegrationIcon({
  kind,
  name,
  size = 18,
}: {
  kind: string;
  name: string;
  size?: number;
}) {
  const color =
    kind === "slack"
      ? "#e01e5a"
      : kind === "discord"
        ? "#5865f2"
        : kind === "email"
          ? "#4a7dd6"
          : "var(--ember)";
  const glyph =
    kind === "slack" ? (
      <path d="M9 4v7M15 13v7M4 15h7M13 9h7" />
    ) : kind === "discord" ? (
      <>
        <path d="M7 6h10a3 3 0 0 1 3 3v6a2 2 0 0 1-2 2h-2l-1 2-2-2H9l-2 2-1-2H6a2 2 0 0 1-2-2V9a3 3 0 0 1 3-3Z" />
        <path d="M9.5 11h.01M14.5 11h.01" />
      </>
    ) : kind === "email" ? (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ) : (
      <>
        <path d="M10 13a4 4 0 0 0 5.6 0l2.4-2.4a4 4 0 0 0-5.6-5.6L11 6.4" />
        <path d="M14 11a4 4 0 0 0-5.6 0L6 13.4a4 4 0 0 0 5.6 5.6l1.4-1.4" />
      </>
    );
  return (
    <span
      className="integration-badge"
      style={{ color, width: size, height: size }}
      title={`${name} (${kind})`}
      aria-label={`${name} (${kind})`}
    >
      <svg
        viewBox="0 0 24 24"
        width={size * 0.62}
        height={size * 0.62}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {glyph}
      </svg>
    </span>
  );
}
