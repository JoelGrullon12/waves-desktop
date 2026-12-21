// TIDAL serves artwork over HTTPS. The v2 API already resolves artwork to a
// CDN href (`https://resources.tidal.com/images/<uuid>/<size>.jpg`); the CDN
// only serves the exact sizes declared on the artwork resource, so a stored
// href is returned unchanged. Legacy always built the URL from the artwork id.
export function artworkUrl(coverId: string | null | undefined, size = 640): string | undefined {
  if (!coverId) return undefined;
  if (/^https?:\/\//.test(coverId)) return coverId;
  return `https://tidal.com/images/${coverId}/${size}x${size}.jpg`;
}

// Artwork shown big (Now playing, the system's media controls, the phone
// remote, the image viewer), where the 320 px file the lists use looks blurry.
// TIDAL artwork addresses end in "<width>x<height>.jpg" and the CDN serves
// album covers at 1280 px as well (checked 2026-12-21 on 40 covers; most
// playlists have it too), so the address is rewritten instead of asking the
// API again. Callers that show it fall back to the normal file if it fails.
export const LARGE_ARTWORK_SIZE = 1280;
const SIZED_ARTWORK_FILE = /\/\d+x\d+\.jpg(\?.*)?$/;

export function largeArtworkUrl(coverId: string | null | undefined): string | undefined {
  const url = artworkUrl(coverId, LARGE_ARTWORK_SIZE);
  return url?.replace(SIZED_ARTWORK_FILE, `/${LARGE_ARTWORK_SIZE}x${LARGE_ARTWORK_SIZE}.jpg`);
}
