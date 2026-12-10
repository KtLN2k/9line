/**
 * The 9line section-heading mark: the orange slash opens the heading (right side in RTL) and is
 * glued to the first word, so a heading that wraps never leaves the slash alone on a line.
 */
export function Slashed({ text }: { text: string }) {
  const cut = text.indexOf(' ');
  const first = cut > 0 ? text.slice(0, cut) : text;
  return (
    <>
      <span className="whitespace-nowrap">
        <span aria-hidden className="heading-slash" />
        {first}
      </span>
      {cut > 0 && text.slice(cut)}
    </>
  );
}
