const trackIdPattern = /^[A-Za-z0-9]{22}$/;

export function parseSpotifyTrack(value: string) {
  const input = value.trim();
  if (input.startsWith("spotify:track:")) {
    const id = input.slice("spotify:track:".length);
    return trackIdPattern.test(id) ? id : null;
  }
  try {
    const url = new URL(input);
    if (url.origin !== "https://open.spotify.com" || url.username || url.password) return null;
    const match = url.pathname.match(/^\/(?:intl-[a-z]{2}\/)?(?:embed\/)?track\/([A-Za-z0-9]{22})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function spotifyTrackUrl(id: string) {
  return "https://open.spotify.com/track/" + id;
}

export type SpotifyTrackDetails = {
  title: string;
  artists: string[];
  cover?: string;
};

type PlaybackState = { data: { isPaused: boolean; isBuffering?: boolean; playingURI?: string; position?: number; duration?: number } };

export interface SpotifyController {
  play(): void;
  pause(): void;
  resume(): void;
  destroy(): void;
  addListener(event: "ready" | "playback_started", listener: () => void): void;
  addListener(event: "playback_update", listener: (event: PlaybackState) => void): void;
}

interface SpotifyApi {
  createController(
    element: HTMLElement,
    options: { uri: string; width: string; height: number; theme: "dark" },
    callback: (controller: SpotifyController) => void,
  ): void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyApi) => void;
  }
}

let apiPromise: Promise<SpotifyApi> | undefined;

export function loadSpotifyApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://open.spotify.com/embed/iframe-api/v1";
    script.async = true;
    const timeout = window.setTimeout(fail, 8000);
    function fail() {
      window.clearTimeout(timeout);
      script.remove();
      delete window.onSpotifyIframeApiReady;
      apiPromise = undefined;
      reject(new Error("Spotify iframe API unavailable"));
    }
    script.onerror = fail;
    window.onSpotifyIframeApiReady = api => {
      window.clearTimeout(timeout);
      script.onerror = null;
      resolve(api);
    };
    document.head.append(script);
  });
  return apiPromise;
}
