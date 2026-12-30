async function request(url) {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error("Сервер прогноза не отвечает");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : null;
    throw new Error(detail ?? "Сервер прогноза не отвечает");
  }
  return response;
}

export async function fetchRuns() {
  return (await request("/api/runs")).json();
}

export async function fetchOutline() {
  return (await request("/outline.json")).json();
}

export async function fetchPoint(run, lat, lon) {
  const query = new URLSearchParams({ run, lat: lat.toFixed(4), lon: lon.toFixed(4) });
  return (await request(`/api/point?${query}`)).json();
}

export function createImageLoader() {
  const cache = new Map();
  return (run, layer, step) => {
    const url = `/api/layers/${run}/${layer}/${step}.png`;
    if (!cache.has(url)) {
      const image = request(url)
        .then((response) => response.blob())
        .then((blob) =>
          createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }),
        );
      image.catch(() => cache.delete(url));
      cache.set(url, image);
    }
    return cache.get(url);
  };
}
