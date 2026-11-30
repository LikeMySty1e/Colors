import { useEffect, useRef, useState } from "react";
import type { PaletteColor } from "@/lib/palette-db";

export default function ColorDetails({ color, onSave }: {
  color: PaletteColor;
  onSave: (color: PaletteColor) => void;
}) {
  const [draft, setDraft] = useState(color);
  const pending = useRef<PaletteColor>();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const saveRef = useRef(onSave);

  useEffect(() => {
    saveRef.current = onSave;
  }, [onSave]);

  useEffect(() => () => {
    clearTimeout(timer.current);
    if (pending.current) saveRef.current(pending.current);
  }, []);

  function update(details: Partial<Pick<PaletteColor, "note" | "date">>) {
    const next = { ...draft, ...details };
    setDraft(next);
    pending.current = { ...next, note: next.note.trim() };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const current = pending.current;
      pending.current = undefined;
      if (current) saveRef.current(current);
    }, 500);
  }

  return (
    <div className="color-details" role="group" aria-label={"Этикетка " + color.hex}>
      <div className="label-top">
        <textarea aria-label="Подпись" rows={2} maxLength={500}
          value={draft.note} onChange={event => update({ note: event.target.value })} />
      </div>
      <div className="label-bottom">
        <input aria-label="Дата" type="date" value={draft.date}
          onInput={event => update({ date: event.currentTarget.value })} />
        <strong className="label-hex">{color.hex}</strong>
      </div>
    </div>
  );
}
