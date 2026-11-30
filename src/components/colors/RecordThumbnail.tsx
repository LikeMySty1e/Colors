export default function RecordThumbnail({ colors, hidden = false, standalone = false }: {
  colors: string[];
  hidden?: boolean;
  standalone?: boolean;
}) {
  const fill = colors.length > 1 ? "conic-gradient(" + colors.map((color, index) =>
    color + " " + index / colors.length * 100 + "% " + (index + 1) / colors.length * 100 + "%"
  ).join(",") + ")" : colors[0];

  return <span className={standalone ? "shelf-mini standalone-record" : "shelf-mini"}
    style={{ background: fill, visibility: hidden ? "hidden" : undefined }} aria-hidden="true" />;
}
