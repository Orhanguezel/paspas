"use client";
import { Button as UiButton } from "../ui/Controls";

import { useId } from "react";
import type { SektorPazari } from "../firma-bulma-api";
import { countryLabel } from "../countries";
import world from "./world.json";

export function MarketMap({
  origin,
  markets,
  onSelect,
}: {
  origin: string;
  markets: SektorPazari[];
  onSelect: (market: SektorPazari) => void;
}) {
  const id = useId().replace(/:/g, "");
  const home = world.find((country) => country.iso === origin);
  const points = markets
    .filter(
      (market) =>
        market.countryCode &&
        world.some((country) => country.iso === market.countryCode) &&
        !market.domestic,
    )
    .slice(0, 6);

  return (
    <div className="relative min-w-0">
      <svg
        viewBox="0 10 720 315"
        className="w-full"
        role="img"
        aria-label={`${countryLabel(origin)} merkezli pazar fırsatları haritası`}
      >
        <defs>
          <radialGradient id={`${id}-light`}>
            <stop offset="0" stopColor="var(--ui-chart-6)" stopOpacity=".32" />
            <stop offset="1" stopColor="var(--ui-emphasis)" stopOpacity="0" />
          </radialGradient>
          <marker
            id={`${id}-arrow`}
            markerWidth="6"
            markerHeight="6"
            refX="4"
            refY="3"
            orient="auto"
          >
            <path d="M0 0L6 3L0 6" fill="none" stroke="var(--ui-live)" />
          </marker>
        </defs>
        <ellipse
          cx="410"
          cy="135"
          rx="270"
          ry="180"
          fill={`url(#${id}-light)`}
        />
        {world
          .filter((country) => country.iso !== "AQ")
          .map((country, index) => (
            <path
              key={index}
              d={country.path}
              fill={
                country.iso === origin
                  ? "var(--ui-chart-1)"
                  : points.some((market) => market.countryCode === country.iso)
                    ? "var(--ui-live-emphasis)"
                    : "var(--ui-info-emphasis)"
              }
              stroke="var(--ui-line-strong)"
              strokeWidth=".55"
            />
          ))}
        {home &&
          points.map((market, index) => {
            const destination = world.find(
              (country) => country.iso === market.countryCode,
            );
            if (!destination) return null;
            const bend =
              Math.min(home.y, destination.y) -
              Math.max(25, Math.abs(home.x - destination.x) * 0.2);
            return (
              <g
                key={market.country}
                role="button"
                tabIndex={0}
                aria-label={`${countryLabel(market.country)} pazarını incele`}
                onClick={() => onSelect(market)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(market);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                <path
                  d={`M${home.x},${home.y} Q${(home.x + destination.x) / 2},${bend} ${destination.x},${destination.y}`}
                  fill="none"
                  stroke={market.originCurrent ? "var(--ui-live)" : "var(--ui-info)"}
                  strokeWidth={market.originCurrent ? 2 : 1.3}
                  strokeDasharray={market.originCurrent ? undefined : "4 5"}
                  markerEnd={`url(#${id}-arrow)`}
                />
                <circle
                  cx={destination.x}
                  cy={destination.y}
                  r="11"
                  fill="var(--ui-emphasis)"
                  stroke="var(--ui-live-line)"
                />
                <text
                  x={destination.x}
                  y={destination.y + 4}
                  textAnchor="middle"
                  fill="var(--ui-on-emphasis)"
                  fontSize="11"
                  fontWeight="700"
                >
                  {index + 1}
                </text>
                <title>
                  {countryLabel(market.country)} · {market.current.toLocaleString("tr-TR")} kayıt · Menşe ülkenizden {market.originCurrent.toLocaleString("tr-TR")}
                </title>
              </g>
            );
          })}
        {home ? (
          <g>
            <circle cx={home.x} cy={home.y} r="17" fill="var(--ui-info)" opacity=".18" />
            <circle cx={home.x} cy={home.y} r="6" fill="var(--ui-on-emphasis)" stroke="var(--ui-live)" strokeWidth="3" />
          </g>
        ) : null}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-2 px-4 text-[11px] text-sunplex-muted-content">
        {points.map((market, index) => (
          <UiButton
            key={market.country}
            type="button"
            onClick={() => onSelect(market)}
            className="hover:text-sunplex-live-ink"
          >
            <span className="mr-1 text-sunplex-live-ink">{index + 1}.</span>
            {countryLabel(market.country)}
          </UiButton>
        ))}
      </div>
      <p className="mt-3 px-4 text-[10px] leading-4 text-sunplex-muted-content">
        Düz çizgi: menşe ülkenizden kayıt var · Kesikli: incelenecek pazar. Coğrafi çizgiler lojistik güzergâh değildir.
      </p>
    </div>
  );
}
