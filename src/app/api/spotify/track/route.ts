import { parseSpotifyTrack, spotifyTrackUrl, type SpotifyTrackDetails } from "@/lib/spotify-embed";

type EmbedData = {
  props?: { pageProps?: { state?: { data?: { entity?: {
    name?: string;
    artists?: { name?: string }[];
    visualIdentity?: { image?: { url?: string; maxWidth?: number }[] };
  } } } } };
};

async function readEmbedTrack(id: string): Promise<SpotifyTrackDetails | undefined> {
  const response = await fetch(`https://open.spotify.com/embed/track/${id}`, {
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) return;

  // The public player supplies its artist credits in its initial JSON. oEmbed omits them.
  const html = await response.text();
  const json = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) return;
  const data = JSON.parse(json) as EmbedData;
  const track = data.props?.pageProps?.state?.data?.entity;
  if (!track?.name) return;

  const images = track.visualIdentity?.image ?? [];
  const cover = images.find(image => image.maxWidth === 300)?.url ?? images[0]?.url;
  const artists = track.artists?.flatMap(artist => artist.name ? [artist.name] : []) ?? [];
  return { title: track.name, artists, cover };
}

async function readOEmbedTrack(id: string): Promise<SpotifyTrackDetails | undefined> {
  const url = new URL("https://open.spotify.com/oembed");
  url.searchParams.set("url", spotifyTrackUrl(id));
  const response = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000) });
  if (!response.ok) return;
  const data = await response.json() as { title?: string; thumbnail_url?: string };
  if (!data.title) return;
  return { title: data.title, artists: [], cover: data.thumbnail_url };
}

export async function GET(request: Request) {
  const id = parseSpotifyTrack(`spotify:track:${new URL(request.url).searchParams.get("id") ?? ""}`);
  if (!id) return Response.json({ error: "Invalid Spotify track ID" }, { status: 400 });

  const details = await readEmbedTrack(id).catch(() => undefined)
    ?? await readOEmbedTrack(id).catch(() => undefined);
  if (!details) return Response.json({ error: "Spotify track metadata unavailable" }, { status: 502 });
  return Response.json(details);
}
