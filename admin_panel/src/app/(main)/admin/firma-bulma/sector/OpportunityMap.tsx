"use client";

import type { SektorPazari } from "../firma-bulma-api";
import { countryLabel } from "../countries";
import world from "./world.json";

export function OpportunityMap({
  markets,
  origin,
  selected,
  onSelect,
}: {
  markets: SektorPazari[];
  origin: string | null;
  selected: SektorPazari | null;
  onSelect: (market: SektorPazari) => void;
}) {
  const byCountry = new Map(
    markets
      .filter((market) => market.countryCode)
      .map((market) => [market.countryCode!, market]),
  );
  const fill = (iso: string) => {
    const market = byCountry.get(iso);
    if (iso === origin || market?.ownCurrent) return "var(--ui-chart-1)";
    if (!market?.eligible) return "var(--ui-line)";
    if (market.competition === "high") return "var(--ui-chart-3)";
    return market.score !== null && market.score >= 65 ? "var(--ui-chart-6)" : "var(--ui-live-line)";
  };

  return (
    <svg
      viewBox="0 10 720 315"
      className="h-full w-full"
      role="img"
      aria-label="Dünya fırsat ve rekabet haritası"
    >
      <rect x="0" y="10" width="720" height="315" rx="12" fill="var(--ui-muted)" />
      {world
        .filter((country) => country.iso !== "AQ")
        .map((country, index) => {
          const market = byCountry.get(country.iso);
          const description = `${countryLabel(country.iso)}${country.iso === origin ? " · Analiz menşei" : ""}${market ? ` · ${market.current.toLocaleString("tr-TR")} kayıt${market.eligible ? ` · Öncelik ${market.score}` : " · Sınırlı veri"}` : " · Yeterli kayıt yok"}`;
          return (
            <path
              key={index}
              d={country.path}
              fill={fill(country.iso)}
              stroke={selected?.countryCode === country.iso ? "var(--ui-content)" : "var(--ui-on-emphasis)"}
              strokeWidth={selected?.countryCode === country.iso ? 1.8 : 0.75}
              role={market ? "button" : undefined}
              tabIndex={market ? 0 : undefined}
              aria-label={description}
              onClick={() => market && onSelect(market)}
              onKeyDown={(event) => {
                if (market && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onSelect(market);
                }
              }}
              className={market ? "cursor-pointer transition-opacity hover:opacity-70 focus:opacity-70" : undefined}
            >
              <title>{description}</title>
            </path>
          );
        })}
      {world
        .filter(
          (country) =>
            country.iso === origin || country.iso === selected?.countryCode,
        )
        .map((country) => (
          <g key={country.iso} pointerEvents="none">
            <circle cx={country.x} cy={country.y} r="5" fill="var(--ui-on-emphasis)" stroke="var(--ui-emphasis)" strokeWidth="2" />
            <rect x={Math.min(640, Math.max(0, country.x - 33))} y={country.y - 26} width="66" height="18" rx="5" fill="var(--ui-emphasis)" />
            <text x={Math.min(673, Math.max(33, country.x))} y={country.y - 13} textAnchor="middle" fill="var(--ui-on-emphasis)" fontSize="10" fontWeight="700">
              {country.iso === origin ? "Analiz menşei" : country.iso}
            </text>
          </g>
        ))}
    </svg>
  );
}
