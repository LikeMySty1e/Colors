import type { CSSProperties, FocusEvent, PointerEvent } from "react";
import type { Collection } from "@/lib/palette-db";
import { initialOrder, orderColors, type PaletteOrder } from "@/lib/palette-order";

function positionName(event: FocusEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>) {
  const button = event.currentTarget;
  const disc = button.querySelector(".shelf-mini");
  if (!disc) return;
  const bounds = disc.getBoundingClientRect();
  const edge = Math.max(bounds.right + 13, button.getBoundingClientRect().right);
  button.style.setProperty("--name-left", edge + 8 + "px");
  button.style.setProperty("--name-top", bounds.top + 10 + "px");
}

export default function RecordShelf({ collections, orders, active, busy, hiddenPreviews, onSelect, onCreate }: {
  collections: Collection[];
  orders: Record<string, PaletteOrder>;
  active: string;
  busy: boolean;
  hiddenPreviews?: string[];
  onSelect: (id: string) => void;
  onCreate: () => void;
}) {
  return (
    <aside className="panel record-shelf" aria-labelledby="shelf-title">
      <div className="shelf-heading">
        <h2 id="shelf-title">Коллекции</h2>
        <button className="button shelf-add" type="button" onPointerEnter={positionName} onFocus={positionName} disabled={busy} onClick={onCreate}
          aria-label="Новая коллекция" title="Новая коллекция">+</button>
      </div>
      <div className="shelf-records">
        {collections.map((record, index) => {
          const colors = orderColors(record.colors.map(color => color.hex), orders[record.id] ?? initialOrder);
          const fill = colors.length > 1 ? "conic-gradient(" + colors.map((color, index) =>
            color + " " + index / colors.length * 100 + "% " + (index + 1) / colors.length * 100 + "%"
          ).join(",") + ")" : colors[0];
          return (
            <button type="button" key={record.id} data-record={record.id} className="shelf-record" style={{ "--shelf-layer": index + 1 } as CSSProperties}
              aria-current={active === record.id ? "true" : undefined}
              onPointerEnter={positionName} onFocus={positionName} disabled={busy} onClick={() => onSelect(record.id)} aria-label={record.name}>
              <span className="shelf-mini" style={{ background: fill, visibility: hiddenPreviews?.includes(record.id) ? "hidden" : undefined }} aria-hidden="true" />
              <span className="shelf-name" aria-hidden="true">{record.name}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
