export const recordSpeeds = [100 / 3, 45, 78];
const speedLabels = ["33⅓", "45", "78"];

export function TurntableRivets() {
  return (
    <div className="turntable-housing" aria-hidden="true">
      {["top-left", "top-right", "bottom-left", "bottom-right"].map(corner => (
        <svg key={corner} className="turntable-rivet" viewBox="0 0 20 20" fill="none" focusable="false">
          <circle cx="10" cy="10" r="8.5" fill="#22232a" stroke="#4c4a55" />
          <circle cx="10" cy="10" r="5.5" fill="#2d2c35" />
          <path d="M7.5 12.5l5-5" stroke="#777380" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      ))}
    </div>
  );
}

export default function TurntableControls({ playing, speed, disabled, onToggle, onSpeed }: {
  playing: boolean;
  speed: number;
  disabled: boolean;
  onToggle: () => void;
  onSpeed: (speed: number) => void;
}) {
  return (
    <div className="turntable-controls" role="group" aria-label="Управление проигрывателем">
      <button type="button" className="turntable-start" aria-label={playing ? "Остановить пластинку" : "Запустить пластинку"}
        aria-pressed={playing} disabled={disabled} onClick={onToggle}>
        <svg className="turntable-key" viewBox="0 0 54 54" fill="none" aria-hidden="true" focusable="false">
          <circle cx="27" cy="27" r="25" fill="#14151a" stroke="#565360" />
          <circle cx="27" cy="27" r="20" fill="#292830" stroke="#393742" />
          {playing
            ? <rect x="22" y="22" width="10" height="10" rx="1.5" fill="currentColor" />
            : <path d="M23 20.5 34 27 23 33.5Z" fill="currentColor" />}
          <circle className="turntable-led" cx="27" cy="42" r="2" />
        </svg>
        <span>START / STOP</span>
      </button>
      <label className="turntable-speed">
        <svg className="turntable-dial" viewBox="0 0 100 100" fill="none" aria-hidden="true" focusable="false">
          <circle cx="50" cy="50" r="47" fill="#14151a" stroke="#51505a" />
          <path d="M13 32l5 2.5M50 8v6m37 18-5 2.5" stroke="#85818f" strokeWidth="2" strokeLinecap="round" />
          <circle cx="50" cy="50" r="32" fill="#292830" stroke="#565360" strokeWidth="1.5" />
          <circle cx="50" cy="50" r="26" stroke="#3a3843" />
          <path className="turntable-dial-marker" data-speed={speed} d="M50 25v10"
            stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <span className="turntable-speed-text">
          Скорость
          <strong>{speedLabels[speed]} <span>об/мин</span></strong>
        </span>
        <input type="range" min={0} max={2} step={1} value={speed} aria-label="Скорость пластинки"
          aria-valuetext={speedLabels[speed] + " оборотов в минуту"} onChange={event => onSpeed(+event.currentTarget.value)} />
      </label>
    </div>
  );
}
