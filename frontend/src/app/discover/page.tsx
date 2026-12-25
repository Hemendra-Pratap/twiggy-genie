"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Info, Search, Star } from "lucide-react";
import { RestaurantImage } from "@/components/shared/RestaurantImage";
import { restaurantService } from "@/services/restaurants";
import { useUIStore } from "@/stores/ui-store";

const CITIES = ["", "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const CUISINES = [
  "",
  "North Indian",
  "South Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

export default function DiscoverPage() {
  const searchParams = useSearchParams();
  const { selectedCity } = useUIStore();

  const [cityOverride, setCityOverride] = useState<{
    base: string;
    value: string;
  } | null>(null);
  const [cuisine, setCuisine] = useState(searchParams.get("cuisine") || "");
  const [q, setQ] = useState("");
  const [vegAvailable, setVegAvailable] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [priceBand, setPriceBand] = useState<string>("");
  const [minRating, setMinRating] = useState<string>("");
  const [page, setPage] = useState(1);

  const city =
    cityOverride && cityOverride.base === selectedCity
      ? cityOverride.value
      : selectedCity;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [
      "restaurants",
      { city, cuisine, q, vegAvailable, onlyOpen, priceBand, minRating, page },
    ],
    queryFn: () =>
      restaurantService.list({
        city: city || undefined,
        cuisine: cuisine || undefined,
        q: q.trim() || undefined,
        veg_available: vegAvailable ? true : undefined,
        is_open: onlyOpen ? true : undefined,
        price_band: priceBand ? Number(priceBand) : undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        user_city: selectedCity,
        page,
        page_size: 12,
      }),
  });

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#29231F] sm:text-4xl">
            Find your next{" "}
            <span className="font-editorial italic text-[#F47721]">favourite.</span>
          </h1>
          <p className="mt-1 text-sm text-[#76675B]">
            120 sample restaurants across 6 cities. Availability, ratings, and
            delivery estimates are simulated.
          </p>
        </div>
        {data && (
          <p className="tabular-nums text-xs font-semibold text-[#76675B]">
            Showing {data.items.length} of {data.total} kitchens
          </p>
        )}
      </div>

      <div className="flex items-center gap-2.5 rounded-2xl border border-[#F5B544]/40 bg-[#F4CB69]/20 px-4 py-3 text-xs font-medium text-[#29231F]">
        <Info className="h-4 w-4 shrink-0 text-[#B76A17]" />
        <span>
          <strong>Demo Dataset Notice:</strong> Restaurant profiles, prices,
          and open/closed states are seeded from the official competition
          dataset for demonstration.
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {CUISINES.map((c) => {
          const active = cuisine === c;
          return (
            <button
              key={c || "all"}
              type="button"
              onClick={() => {
                setCuisine(c);
                setPage(1);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#F47721] text-white shadow-sm"
                  : "border border-[#F3E9DC] bg-white text-[#29231F] hover:border-[#F47721]"
              }`}
            >
              {c || "All Cuisines"}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 rounded-2xl border border-[#F3E9DC] bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="relative sm:col-span-2 xl:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#76675B]" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, cuisine, or city..."
            aria-label="Search restaurants"
            className="w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] py-2 pl-9 pr-3 text-sm focus:border-[#F47721] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by city"
          value={city}
          onChange={(e) => {
            setCityOverride({ base: selectedCity, value: e.target.value });
            setPage(1);
          }}
          className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm focus:border-[#F47721] focus:outline-none"
        >
          <option value="">All Cities</option>
          {CITIES.filter(Boolean).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by price band"
          value={priceBand}
          onChange={(e) => {
            setPriceBand(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm focus:border-[#F47721] focus:outline-none"
        >
          <option value="">Any Price Band</option>
          <option value="1">₹ (Budget)</option>
          <option value="2">₹₹ (Moderate)</option>
          <option value="3">₹₹₹ (Premium)</option>
        </select>

        <select
          aria-label="Filter by minimum rating"
          value={minRating}
          onChange={(e) => {
            setMinRating(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm focus:border-[#F47721] focus:outline-none"
        >
          <option value="">Any Rating</option>
          <option value="3.5">3.5+ ★</option>
          <option value="4.0">4.0+ ★</option>
          <option value="4.5">4.5+ ★</option>
        </select>

        <div className="flex flex-wrap items-center gap-5 sm:col-span-2 xl:col-span-5 pt-1 text-xs font-semibold text-[#29231F]">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={vegAvailable}
              onChange={(e) => {
                setVegAvailable(e.target.checked);
                setPage(1);
              }}
              className="accent-[#F47721]"
            />
            Vegetarian dishes available
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={onlyOpen}
              onChange={(e) => {
                setOnlyOpen(e.target.checked);
                setPage(1);
              }}
              className="accent-[#F47721]"
            />
            Open now only
          </label>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-2xl border border-[#F3E9DC] bg-white"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#C43D32]/25 bg-[#C43D32]/5 p-6 text-sm text-[#C43D32] flex items-center justify-between">
          <span>
            {error instanceof Error ? error.message : "Failed to load restaurants."}
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-xl bg-[#C43D32] px-4 py-1.5 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-2xl border border-[#F3E9DC] bg-white p-10 text-center text-sm text-[#76675B]">
          No restaurants matched your filters.
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {data.items.map((r) => (
              <Link
                key={r.id}
                href={`/discover/${r.id}`}
                className="group overflow-hidden rounded-2xl border border-[#F3E9DC] bg-white transition-all hover:border-[#F47721] hover:shadow-md flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-36 w-full overflow-hidden bg-[#F3E9DC]">
                    <RestaurantImage
                      restaurantId={r.id}
                      cuisine={r.cuisine}
                      alt={`Representative food photography for ${r.cuisine}`}
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span
                      className={`absolute right-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-sm ${
                        r.is_open
                          ? "bg-[#287A50] text-white"
                          : "bg-[#C43D32] text-white"
                      }`}
                    >
                      {r.is_open ? "Open" : "Closed"}
                    </span>
                  </div>

                  <div className="p-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#F47721]">
                      {r.cuisine} · {r.city}
                    </span>
                    <h2 className="mt-1 font-display text-lg font-bold text-[#29231F] group-hover:text-[#D85D12]">
                      {r.name}
                    </h2>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#76675B]">
                      {r.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#F3E9DC] px-4 py-3 text-xs font-semibold text-[#29231F]">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-[#F5B544] text-[#F5B544]" />
                    {r.rating}
                  </span>
                  <span className="tabular-nums text-[#76675B]">
                    {"₹".repeat(r.price_band)}
                  </span>
                  {r.eta && (
                    <span className="inline-flex items-center gap-1 tabular-nums text-[#76675B]">
                      <Clock className="h-3.5 w-3.5 text-[#F47721]" />
                      ~{r.eta.total_eta_minutes}m
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-xl border border-[#F3E9DC] bg-white px-4 py-2 text-sm font-semibold text-[#29231F] hover:border-[#F47721] disabled:opacity-40"
              >
                Previous
              </button>
              <span className="tabular-nums text-xs font-semibold text-[#76675B]">
                Page {data.page} of {data.total_pages}
              </span>
              <button
                type="button"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-xl border border-[#F3E9DC] bg-white px-4 py-2 text-sm font-semibold text-[#29231F] hover:border-[#F47721] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
