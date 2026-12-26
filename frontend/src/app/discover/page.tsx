"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Info, Plus, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { RestaurantImage } from "@/components/shared/RestaurantImage";
import { useCartMutations } from "@/hooks/use-commerce";
import { ApiError } from "@/lib/api-client";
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedCity } = useUIStore();
  const { addItem } = useCartMutations();
  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"dishes" | "restaurants">("dishes");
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

  const {
    data: restaurantData,
    isLoading: isLoadingRestaurants,
    error: restaurantError,
    refetch: refetchRestaurants,
  } = useQuery({
    queryKey: [
      "restaurants",
      { city, cuisine, q, vegAvailable, onlyOpen, priceBand, minRating, page },
    ],
    enabled: viewMode === "restaurants",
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

  const {
    data: dishData,
    isLoading: isLoadingDishes,
    error: dishError,
    refetch: refetchDishes,
  } = useQuery({
    queryKey: [
      "dishes",
      { city, cuisine, q, vegAvailable, onlyOpen, priceBand, minRating, page },
    ],
    enabled: viewMode === "dishes",
    queryFn: () =>
      restaurantService.listDishes({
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

  const isLoading = viewMode === "dishes" ? isLoadingDishes : isLoadingRestaurants;
  const error = viewMode === "dishes" ? dishError : restaurantError;
  const refetch = viewMode === "dishes" ? refetchDishes : refetchRestaurants;
  const activeTotal = viewMode === "dishes" ? dishData?.total : restaurantData?.total;
  const activeCount =
    viewMode === "dishes" ? dishData?.items.length : restaurantData?.items.length;
  const activePage = viewMode === "dishes" ? dishData?.page : restaurantData?.page;
  const activeTotalPages =
    viewMode === "dishes" ? dishData?.total_pages : restaurantData?.total_pages;

  const handleAddToCart = async (dishId: string) => {
    setAddingDishId(dishId);
    try {
      await addItem.mutateAsync({ dishId, quantity: 1 });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push("/login?returnTo=/discover");
      }
    } finally {
      setAddingDishId(null);
    }
  };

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
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Browse mode"
            className="inline-flex rounded-xl border border-[#F3E9DC] bg-white p-1"
          >
            <button
              type="button"
              onClick={() => {
                setViewMode("dishes");
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "dishes"
                  ? "bg-[#F47721] text-white"
                  : "text-[#76675B] hover:text-[#29231F]"
              }`}
            >
              Dishes
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode("restaurants");
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "restaurants"
                  ? "bg-[#F47721] text-white"
                  : "text-[#76675B] hover:text-[#29231F]"
              }`}
            >
              Restaurants
            </button>
          </div>
          {activeTotal !== undefined && activeCount !== undefined && (
            <p className="tabular-nums text-xs font-semibold text-[#76675B]">
              Showing {activeCount} of {activeTotal}{" "}
              {viewMode === "dishes" ? "dishes" : "kitchens"}
            </p>
          )}
        </div>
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
      ) : activeCount === 0 || !activeCount ? (
        <div className="rounded-2xl border border-[#F3E9DC] bg-white p-10 text-center space-y-3">
          <p className="text-sm text-[#76675B]">
            {city && cuisine
              ? `No ${cuisine} ${viewMode === "dishes" ? "dishes" : "kitchens"} found in ${city} in the sample dataset.`
              : `No ${viewMode === "dishes" ? "dishes" : "restaurants"} matched your filters.`}
          </p>
          {city && cuisine && (
            <button
              type="button"
              onClick={() => {
                setCityOverride({ base: selectedCity, value: "" });
                setPage(1);
              }}
              className="rounded-xl border border-[#F47721] px-4 py-2 text-xs font-semibold text-[#D85D12] transition-colors hover:bg-[#F47721]/10"
            >
              Show {cuisine} across all cities
            </button>
          )}
        </div>
      ) : (
        <>
          {viewMode === "dishes" && dishData ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {dishData.items.map((d) => {
                const vegLabel =
                  d.veg_type === "veg"
                    ? "Veg"
                    : d.veg_type === "egg"
                      ? "Egg"
                      : "Non-Veg";
                const spiceLabel =
                  d.spice_level >= 4
                    ? "Very Spicy"
                    : d.spice_level >= 2
                      ? "Spicy"
                      : "Mild";
                return (
                  <div
                    key={d.id}
                    className="group overflow-hidden rounded-2xl border border-[#F3E9DC] bg-white transition-all hover:border-[#F47721] hover:shadow-md flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative h-36 w-full overflow-hidden bg-[#F3E9DC]">
                        <RestaurantImage
                          restaurantId={d.restaurant_id}
                          cuisine={d.restaurant_cuisine}
                          alt={`${d.name} from ${d.restaurant_name}`}
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <span
                          className={`absolute right-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-sm ${
                            d.restaurant_is_open
                              ? "bg-[#287A50] text-white"
                              : "bg-[#C43D32] text-white"
                          }`}
                        >
                          {d.restaurant_is_open ? "Open" : "Closed"}
                        </span>
                      </div>

                      <div className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="font-display text-lg font-bold text-[#29231F] leading-snug">
                            {d.name}
                          </h2>
                          <span className="shrink-0 tabular-nums text-base font-extrabold text-[#29231F]">
                            ₹{d.price}
                          </span>
                        </div>

                        <Link
                          href={`/discover/${d.restaurant_id}`}
                          className="block text-xs font-semibold text-[#D85D12] hover:underline"
                        >
                          {d.restaurant_name} · {d.restaurant_city}
                        </Link>

                        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                          <span className="rounded-full bg-[#F3E9DC]/70 px-2.5 py-0.5 text-[#29231F]">
                            {vegLabel}
                          </span>
                          {d.jain_friendly && (
                            <span className="rounded-full bg-[#287A50]/10 px-2.5 py-0.5 text-[#287A50]">
                              Jain
                            </span>
                          )}
                          <span className="rounded-full bg-[#F47721]/10 px-2.5 py-0.5 text-[#D85D12]">
                            {spiceLabel} ({d.spice_level}/5)
                          </span>
                        </div>

                        <p className="text-[11px] text-[#76675B]">
                          Allergens:{" "}
                          {d.allergens.length > 0
                            ? d.allergens.join(", ")
                            : "None listed"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#F3E9DC] px-4 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#29231F]">
                        <Star className="h-3.5 w-3.5 fill-[#F5B544] text-[#F5B544]" />
                        {d.rating}
                        {d.eta && (
                          <span className="ml-2 inline-flex items-center gap-1 text-[#76675B]">
                            <Clock className="h-3.5 w-3.5 text-[#F47721]" />~
                            {d.eta.total_eta_minutes}m
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={!d.restaurant_is_open || addingDishId === d.id}
                        onClick={() => void handleAddToCart(d.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#F47721] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#D85D12] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {addingDishId === d.id ? "Adding..." : "Add to Cart"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {(restaurantData?.items ?? []).map((r) => (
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
          )}

          {activeTotalPages && activeTotalPages > 1 && (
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
                Page {activePage} of {activeTotalPages}
              </span>
              <button
                type="button"
                disabled={page >= activeTotalPages}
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
