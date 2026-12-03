"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { loadSpotifyApi, parseSpotifyTrack, spotifyTrackUrl, type SpotifyController, type SpotifyTrackDetails } from "@/lib/spotify-embed";

export type SpotifyPlayback = { start: (delay?: number) => "sent" | "queued" | "unavailable"; stop: () => void };

type Props = {
  trackId?: string;
  displayHost: HTMLElement | null;
  playing: boolean;
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  busy: boolean;
  onSave: (trackId?: string) => Promise<boolean>;
  onPlayback: (playing: boolean) => void;
  onStartFailed: () => void;
};

const SpotifyTrackPanel = forwardRef<SpotifyPlayback, Props>(function SpotifyTrackPanel(
  { trackId, displayHost, playing, expanded, setExpanded, busy, onSave, onPlayback, onStartFailed }, ref,
) {
  const [draft, setDraft] = useState(trackId ? spotifyTrackUrl(trackId) : "");
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [progress, setProgress] = useState({ position: 0, duration: 0 });
  const [details, setDetails] = useState<SpotifyTrackDetails>();
  const [coverFailed, setCoverFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<SpotifyController>();
  const started = useRef(false);
  const lastPosition = useRef<number>();
  const ready = useRef(false);
  const pendingStart = useRef<number>();
  const cueTimer = useRef<number>();
  const confirmationTimer = useRef<number>();
  const [waitingToStart, setWaitingToStart] = useState(false);

  const cancelStart = useCallback(() => {
    pendingStart.current = undefined;
    window.clearTimeout(cueTimer.current);
    window.clearTimeout(confirmationTimer.current);
  }, []);

  const scheduleStart = useCallback(() => {
    const player = controller.current;
    const deadline = pendingStart.current;
    if (!player || !ready.current || deadline === undefined) return;
    const launch = () => {
      if (pendingStart.current !== deadline) return;
      pendingStart.current = undefined;
      if (started.current) player.resume();
      else player.play();
      confirmationTimer.current = window.setTimeout(() => {
        setWaitingToStart(false);
        setExpanded(true);
        onStartFailed();
      }, 7000);
    };
    const wait = deadline - performance.now();
    if (wait > 0) cueTimer.current = window.setTimeout(launch, wait);
    else launch();
  }, [onStartFailed, setExpanded]);

  useImperativeHandle(ref, () => ({
    start(delay = 0) {
      if (status === "fallback") {
        setExpanded(true);
        return "unavailable";
      }
      cancelStart();
      pendingStart.current = performance.now() + delay;
      setWaitingToStart(true);
      scheduleStart();
      return pendingStart.current === undefined ? "sent" : "queued";
    },
    stop() {
      cancelStart();
      setWaitingToStart(false);
      controller.current?.pause();
    },
  }), [cancelStart, scheduleStart, setExpanded, status]);

  useEffect(() => {
    if (!trackId) return;
    const request = new AbortController();
    void fetch(`/api/spotify/track?id=${encodeURIComponent(trackId)}`, { signal: request.signal })
      .then(async response => {
        if (!response.ok) return;
        const track: SpotifyTrackDetails = await response.json();
        if (!request.signal.aborted) setDetails(track);
      })
      .catch(() => undefined);
    return () => request.abort();
  }, [trackId]);

  useEffect(() => {
    const container = host.current;
    if (!trackId || !container || !displayHost) return;
    let active = true;
    let fallback = false;
    const uri = "spotify:track:" + trackId;
    const placeholder = document.createElement("div");
    container.append(placeholder);

    function useFallback() {
      if (!active || fallback) return;
      fallback = true;
      controller.current?.destroy();
      controller.current = undefined;
      container?.replaceChildren();
      if (pendingStart.current !== undefined) {
        setExpanded(true);
        onStartFailed();
      }
      cancelStart();
      setWaitingToStart(false);
      setStatus("fallback");
    }

    const deadline = window.setTimeout(useFallback, 12000);
    void loadSpotifyApi().then(api => {
      if (!active || fallback) return;
      api.createController(placeholder, { uri, width: "100%", height: 152, theme: "dark" }, player => {
        if (!active || fallback) {
          player.destroy();
          return;
        }
        controller.current = player;
        const frame = container.querySelector("iframe");
        if (frame) frame.loading = "eager";
        player.addListener("ready", () => {
          if (!active || fallback) return;
          window.clearTimeout(deadline);
          ready.current = true;
          setStatus("ready");
          scheduleStart();
        });
        player.addListener("playback_update", event => {
          if (!active || fallback || !event.data) return;
          if (event.data.playingURI && event.data.playingURI !== uri) return;
          const { position, duration, isBuffering, isPaused } = event.data;
          const previousPosition = lastPosition.current;
          if (typeof position === "number") {
            lastPosition.current = position;
            if (typeof duration === "number") setProgress({ position, duration });
          }
          if (isBuffering || isPaused) {
            onPlayback(false);
            if (isBuffering && !isPaused) setWaitingToStart(true);
            else if (started.current) setWaitingToStart(false);
            return;
          }
          // Spotify can report an unpaused player before its playback clock starts moving.
          if (typeof position === "number" && previousPosition !== undefined && position > previousPosition) {
            cancelStart();
            started.current = true;
            setWaitingToStart(false);
            onPlayback(true);
          }
        });
      });
    }).catch(useFallback);

    return () => {
      active = false;
      window.clearTimeout(deadline);
      const player = controller.current;
      controller.current = undefined;
      ready.current = false;
      cancelStart();
      lastPosition.current = undefined;
      player?.destroy();
      container.replaceChildren();
    };
  }, [trackId, displayHost, cancelStart, onPlayback, onStartFailed, scheduleStart, setExpanded]);

  useEffect(() => {
    const frame = host.current?.querySelector("iframe");
    if (frame) frame.tabIndex = expanded ? 0 : -1;
  }, [displayHost, expanded, status]);

  async function save(next?: string) {
    setError("");
    if (!await onSave(next)) setError("Не удалось сохранить трек.");
  }

  const artists = details?.artists.join(", ");
  const detailsLabel = [details?.title, artists].filter(Boolean).join(" · ");

  return displayHost && createPortal(
    <div className="spotify-deck-widget" onKeyDown={event => {
      if (event.key === "Escape" && expanded) {
        setExpanded(false);
        event.currentTarget.querySelector("button")?.focus();
      }
    }}>
      <button type="button" className="spotify-display"
        aria-label={detailsLabel ? `Плеер Spotify: ${detailsLabel}` : "Плеер Spotify"}
        aria-expanded={expanded} aria-controls="spotify-deck-player"
        data-playing={playing} onClick={() => setExpanded(current => !current)}>
        <span className="spotify-display-cover" aria-hidden="true">
          {details?.cover && !coverFailed
            ? <Image src={details.cover} alt="" width={64} height={64} unoptimized onError={() => setCoverFailed(true)} />
            : <span>♪</span>}
        </span>
        <span className="spotify-display-body">
          <span className="spotify-display-header">
            <strong>SPOTIFY</strong>
            <span role={waitingToStart ? "status" : undefined}>{!trackId ? "НЕТ ТРЕКА" : waitingToStart ? "ОЖИДАНИЕ" : status === "loading" ? "ЗАГРУЗКА" : playing ? "PLAY" : "STOP"}</span>
          </span>
          {trackId && <span className="spotify-display-track" title={detailsLabel || undefined}>
            <strong>{details?.title ?? "Трек Spotify"}</strong>
            {artists && <span>{artists}</span>}
          </span>}
          <span className="spotify-display-meter" aria-hidden="true">
            {[25, 45, 70, 50, 90, 65, 38, 72, 94, 58, 76, 33].map((height, index) =>
              <i key={index} style={{ height: height + "%", animationDelay: index * -73 + "ms" }} />)}
          </span>
          <span className="spotify-display-footer">
            <span className="spotify-display-progress" aria-hidden="true">
              <i style={{ width: progress.duration ? Math.min(100, 100 * progress.position / progress.duration) + "%" : "0%" }} />
            </span>
            <span>{Math.floor(progress.position / 60000)}:{String(Math.floor(progress.position / 1000) % 60).padStart(2, "0")}</span>
          </span>
        </span>
      </button>
      <div id="spotify-deck-player" className={expanded ? "spotify-embed" : "spotify-embed spotify-embed-collapsed"} aria-hidden={!expanded}>
        {trackId && <>
          <div className="spotify-host" ref={host} hidden={status === "fallback"} />
          {status === "fallback" && <iframe title="Плеер Spotify" tabIndex={expanded ? 0 : -1}
            src={"https://open.spotify.com/embed/track/" + trackId + "?theme=0"}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" />}
          {status === "loading" && <p className="spotify-note" role="status">Загружаю плеер Spotify…</p>}
          {status === "fallback" && <p className="spotify-note">Запустите трек в самом плеере.</p>}
          <a className="spotify-link" href={spotifyTrackUrl(trackId)} target="_blank" rel="noreferrer" tabIndex={expanded ? 0 : -1}>Открыть в Spotify ↗</a>
        </>}
        {expanded && <form className="spotify-form" onSubmit={event => {
          event.preventDefault();
          const id = parseSpotifyTrack(draft);
          if (!id) {
            setError("Вставьте ссылку на отдельный трек Spotify.");
            return;
          }
          if (id !== trackId) void save(id);
        }}>
          <div className="spotify-form-heading">
            <label htmlFor="spotify-track">{trackId ? "Заменить трек" : "Ссылка на трек"}</label>
            {trackId && <button type="button" className="text-button" disabled={busy}
              onClick={() => void save()}>Открепить трек</button>}
          </div>
          <div className="spotify-form-row">
            <input id="spotify-track" type="text" inputMode="url" autoComplete="off" spellCheck={false}
              value={draft} onChange={event => { setDraft(event.currentTarget.value); setError(""); }}
              placeholder="open.spotify.com/track/…" />
            <button type="submit" className="button" disabled={busy || !draft.trim()}>Прикрепить</button>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </form>}
      </div>
    </div>,
    displayHost,
  );
});

export default SpotifyTrackPanel;
