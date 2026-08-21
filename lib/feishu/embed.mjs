export function safeHttpsUrl(raw) {
  if (!raw) return "";
  let candidate = String(raw).trim();
  if (/^https?%3A/i.test(candidate)) {
    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      return "";
    }
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function videoId(value) {
  return /^[A-Za-z0-9_-]{6,}$/.test(value || "") ? value : "";
}

export function normalizeVideoEmbed(raw) {
  let url = safeHttpsUrl(raw);
  if (!url) return { kind: "invalid", url: "", host: "" };

  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host === "youtu.be") {
    const id = videoId(parsed.pathname.split("/").filter(Boolean)[0]);
    if (id) url = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
  } else if (["youtube.com", "www.youtube.com"].includes(host) && parsed.pathname === "/watch") {
    const id = videoId(parsed.searchParams.get("v"));
    if (id) url = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
  } else if (["bilibili.com", "www.bilibili.com"].includes(host)) {
    const bvid = parsed.pathname.match(/\/video\/(BV[A-Za-z0-9]+)/)?.[1];
    if (bvid) url = `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}`;
  } else if (["vimeo.com", "www.vimeo.com"].includes(host)) {
    const id = parsed.pathname.match(/^\/(\d+)/)?.[1];
    if (id) url = `https://player.vimeo.com/video/${encodeURIComponent(id)}`;
  } else if (["ixigua.com", "www.ixigua.com"].includes(host)) {
    const id = parsed.pathname.match(/^\/(?:video\/)?(\d+)/)?.[1];
    if (id) url = `https://www.ixigua.com/iframe/${encodeURIComponent(id)}?autoplay=0`;
    else if (host === "ixigua.com") parsed.hostname = "www.ixigua.com";
  } else if (["youku.com", "www.youku.com", "v.youku.com"].includes(host)) {
    const id = parsed.pathname.match(/id_([^/.]+)\.html/)?.[1];
    if (id) url = `https://player.youku.com/embed/${encodeURIComponent(id)}`;
  }

  const normalized = new URL(url);
  const normalizedHost = normalized.hostname.toLowerCase();
  const allowed = (
    normalizedHost === "player.bilibili.com"
    || (["www.youtube.com", "www.youtube-nocookie.com"].includes(normalizedHost) && normalized.pathname.startsWith("/embed/"))
    || (normalizedHost === "player.vimeo.com" && normalized.pathname.startsWith("/video/"))
    || (normalizedHost === "www.ixigua.com" && normalized.pathname.startsWith("/iframe/"))
    || (normalizedHost === "player.youku.com" && normalized.pathname.startsWith("/embed/"))
  );
  return { kind: allowed ? "embed" : "link", url: normalized.href, host: normalizedHost };
}
