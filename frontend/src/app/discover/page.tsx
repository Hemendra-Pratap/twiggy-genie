"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Search, Star } from "lucide-react";
import { restaurantService } from "@/services/restaurants";
import { useUIStore } from "@/stores/ui-store";

const CITIES = ["", "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const CUISINES = [
  "",
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

export default function DiscoverPage() {
  const { selectedCity } = useUIStore();
  const [city, setCity] = useState(selectedCity);
  const [cuisine, setCuisine] = useState("");
  const [q, setQ] = useState("");
  const [vegAvailable, setVegAvailable] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [priceBand, setPriceBand] = useState<string>("");
  const [minRating, setMinRating] = useState<string>("");
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif-display text-3xl text-[#17452F] sm:text-4xl">
            Discover Sample Kitchens
          </h1>
          <p className="mt-1 text-sm text-[#292D29]/75">
            Demo dataset of 120 sample restaurants across 6 cities. Availability,
            ratings, and delivery ETAs are simulated.
          </p>
        </div>
        {data && (
          <p className="tabular-nums text-xs font-medium text-[#292D29]/65">
            Showing {data.items.length} of {data.total} restaurants
          </p>
        )}
      </div>

      <div className="mb-8 grid gap-3 rounded-xl border border-[#E5E0D5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#292D29]/45" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, cuisine, or city..."
            aria-label="Search restaurants"
            className="w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] py-2 pl-9 pr-3 text-sm focus:border-[#246B45] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by city"
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm focus:border-[#246B45] focus:outline-none"
        >
          <option value="">All Cities</option>
          {CITIES.filter(Boolean).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by cuisine"
          value={cuisine}
          onChange={(e) => {
            setCuisine(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm focus:border-[#246B45] focus:outline-none"
        >
          <option value="">All Cuisines</option>
          {CUISINES.filter(Boolean).map((c) => (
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
          className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm focus:border-[#246B45] focus:outline-none"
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
          className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm focus:border-[#246B45] focus:outline-none"
        >
          <option value="">Any Rating</option>
          <option value="3.5">3.5+ ★</option>
          <option value="4.0">4.0+ ★</option>
          <option value="4.5">4.5+ ★</option>
        </select>

        <div className="flex items-center gap-4 sm:col-span-2 lg:col-span-6 pt-1 text-xs font-medium text-[#292D29]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={vegAvailable}
              onChange={(e) => {
                setVegAvailable(e.target.checked);
                setPage(1);
              }}
              className="accent-[#246B45]"
            />
            Vegetarian dishes available
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOpen}
              onChange={(e) => {
                setOnlyOpen(e.target.checked);
                setPage(1);
              }}
              className="accent-[#246B45]"
            />
            Open now only
          </label>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-48 animate-pulse rounded-xl border border-[#E5E0D5] bg-white"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error instanceof Error ? error.message : "Failed to load restaurants."}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-xl border border-[#E5E0D5] bg-white p-10 text-center text-sm text-[#292D29]/70">
          No restaurants matched your filters.
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((r) => (
              <Link
                key={r.id}
                href={`/discover/${r.id}`}
                className="group flex flex-col justify-between rounded-xl border border-[#E5E0D5] bg-white p-5 transition-colors hover:border-[#246B45]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-[#246B45]">
                        {r.cuisine} · {r.city}
                      </span>
                      <h2 className="mt-1 font-serif-display text-xl text-[#17452F] group-hover:underline">
                        {r.name}
                      </h2>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        r.is_open
                          ? "bg-[#246B45]/10 text-[#17452F]"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {r.is_open ? "Open" : "Closed"}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#292D29]/70">
                    {r.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#E5E0D5] pt-3 text-xs font-medium text-[#292D29]">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-[#D99A38] text-[#D99A38]" />
                    {r.rating}
                  </span>
                  <span className="tabular-nums">{"₹".repeat(r.price_band)}</span>
                  {r.eta && (
                    <span className="inline-flex items-center gap-1 tabular-nums text-[#292D29]/75">
                      <Clock className="h-3.5 w-3.5 text-[#246B45]" />
                      ~{r.eta.total_eta_minutes}m
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>

          {data.total_pages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-md border border-[#E5E0D5] bg-white px-4 py-2 text-sm font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <span className="tabular-nums text-xs font-medium text-[#292D29]/70">
                Page {data.page} of {data.total_pages}
              </span>
              <button
                type="button"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-[#E5E0D5] bg-white px-4 py-2 text-sm font-medium disabled:opacity-40"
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
