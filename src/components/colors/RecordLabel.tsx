import { useState } from "react";

export default function RecordLabel({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  return (
    <input className="record-title-input" aria-label="Название коллекции" title="Название коллекции"
      maxLength={70} value={draft} onChange={event => setDraft(event.currentTarget.value)}
      onBlur={() => {
        const next = draft.trim() || name;
        setDraft(next);
        if (next !== name) onRename(next);
      }}
      onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur();
      }} />
  );
}
