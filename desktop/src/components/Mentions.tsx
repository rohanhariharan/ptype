/** Renders text with @mentions bolded and gently animated. */
export default function Mentions({ text }: { text: string }) {
  const parts = text.split(/(@[\w-]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^@[\w-]+$/.test(p) ? (
          <span className="mention" key={i}>
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}
