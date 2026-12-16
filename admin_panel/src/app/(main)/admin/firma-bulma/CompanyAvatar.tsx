"use client";
import { useState } from "react";
import { Globe } from "./ui/icons";

const PALETTE = [
  "from-sunplex-info to-sunplex-action",
  "from-sunplex-success to-sunplex-live",
  "from-sunplex-warning to-sunplex-attention",
  "from-sunplex-danger to-sunplex-attention",
  "from-sunplex-discovery to-sunplex-discovery",
  "from-sunplex-live to-sunplex-info",
];
function hash(text: string) {
  let total = 0;
  for (let i = 0; i < text.length; i += 1)
    total = (total * 31 + text.charCodeAt(i)) >>> 0;
  return total;
}
export function CompanyAvatar({
  name,
  domain,
  logoUrl,
  size = 36,
}: {
  name: string;
  domain?: string | null;
  logoUrl?: string | null;
  size?: number;
}) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const clean = String(domain ?? "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
  const gradient = PALETTE[hash(name) % PALETTE.length];
  const candidates = [
    logoUrl && /^https?:\/\//.test(logoUrl) ? logoUrl : null,
    clean
      ? `https://icons.duckduckgo.com/ip3/${encodeURIComponent(clean)}.ico`
      : null,
  ];
  const src = candidates.find((url): url is string =>
    Boolean(url && !failedUrls.includes(url)),
  );
  if (src)
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailedUrls((urls) => [...urls, src])}
        className="shrink-0 rounded-sunplex-control border border-sunplex-line bg-sunplex-surface object-contain p-1"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-sunplex-control bg-gradient-to-br ${gradient} font-black text-sunplex-on-emphasis`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      <Globe size={Math.round(size * 0.5)} strokeWidth={2.2} />
    </span>
  );
}
