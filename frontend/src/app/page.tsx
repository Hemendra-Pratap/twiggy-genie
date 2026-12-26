"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Clock,
  Compass,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS, useCurrentUser } from "@/hooks/use-commerce";
import { authService } from "@/services/auth";
import { restaurantService } from "@/services/restaurants";
import { useUIStore } from "@/stores/ui-store";
import { RestaurantImage } from "@/components/shared/RestaurantImage";

const CUISINE_SHORTCUTS = [
  "North Indian",
  "South Indian",
  "Street Food",
  "Biryani",
  "Chinese",
  "Healthy",
  "Desserts",
  "Seafood",
];

const SUGGESTED_PROMPTS = [
  "Find Jain-friendly dinner under ₹500.",
  "Find spicy South Indian food.",
  "Show vegetarian options without peanuts.",
  "Recommend dinner for two in Bengaluru.",
];

export default function HomePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: user } = useCurrentUser();
  const { selectedCity, setPendingPrompt } = useUIStore();

  const { data: featured, isLoading: featuredLoading } = useQuery({
    queryKey: ["featured-restaurants", selectedCity],
    queryFn: () =>
      restaurantService.list({
        city: selectedCity,
        is_open: true,
        min_rating: 4.0,
        user_city: selectedCity,
        page: 1,
        page_size: 4,
      }),
  });

  async function handlePromptSubmit(text: string) {
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      if (!user) {
        await authService.startDemoSession(selectedCity);
        await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
      }
      setPendingPrompt(trimmed);
      router.push("/genie");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-8 lg:py-10 space-y-12">
      <section className="grid items-center gap-8 xl:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="xl:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F3E9DC] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#D85D12]">
            <Sparkles className="h-3.5 w-3.5 text-[#F47721]" />
            Sample Dataset · 6 Cities · 120 Demo Kitchens
          </div>

          <h1 className="font-display font-extrabold tracking-tight text-[#29231F]">
            <span className="block text-5xl leading-[1.05] sm:text-6xl xl:text-7xl">
              Cravings?
            </span>
            <span className="mt-1.5 block font-editorial italic text-3xl leading-[1.15] text-[#F47721] sm:text-4xl xl:text-5xl">
              Let Genie Handle It.
            </span>
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-[#76675B]">
            Discover sample Indian restaurants, explore menus with dietary and
            allergen guardrails, and order naturally through our MCP-powered AI
            concierge. Availability, ratings, and ETAs are simulated.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handlePromptSubmit(prompt);
            }}
            className="rounded-2xl border border-[#F3E9DC] bg-white p-2 shadow-sm focus-within:border-[#F47721]"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label htmlFor="hero-genie-input" className="sr-only">
                Ask Genie what you are craving
              </label>
              <input
                id="hero-genie-input"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g., Order spicy veg dinner under ₹300 without peanuts..."
                className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-[#29231F] placeholder:text-[#76675B]/60 focus:outline-none sm:text-base"
              />
              <button
                type="submit"
                disabled={submitting || !prompt.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#F47721] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#D85D12] disabled:opacity-50"
              >
                <span>{submitting ? "Starting..." : "Ask Genie"}</span>
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-2">
            {SUGGESTED_PROMPTS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => void handlePromptSubmit(item)}
                className="rounded-xl border border-[#F3E9DC] bg-white px-3 py-1.5 text-xs font-medium text-[#29231F] transition-colors hover:border-[#F47721] hover:text-[#D85D12]"
              >
                {item}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              href="/discover"
              className="inline-flex items-center gap-2 rounded-xl border border-[#F3E9DC] bg-white px-4 py-2.5 text-sm font-semibold text-[#29231F] transition-colors hover:border-[#F47721] hover:text-[#D85D12]"
            >
              <Compass className="h-4 w-4 text-[#F47721]" />
              Explore Restaurants
              <ArrowRight className="h-4 w-4" />
            </Link>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#76675B]">
              <ShieldCheck className="h-4 w-4 text-[#287A50]" />
              Explicit confirmation required before placing any order
            </span>
          </div>
        </motion.div>

        <div className="xl:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-[#F3E9DC] bg-white shadow-sm">
            <div className="relative aspect-[4/3] w-full">
              <Image
                src="/images/hero-street-food.jpg"
                alt="Warm Indian street food spread with dosa, chaat, and paneer tikka"
                fill
                priority
                className="object-cover"
              />
            </div>
            <div className="flex items-center justify-between border-t border-[#F3E9DC] bg-white px-5 py-3.5 text-xs">
              <span className="font-semibold text-[#29231F]">
                Demo Showcase · 3,000 Sample Dishes
              </span>
              <span className="rounded-full bg-[#F4CB69]/35 px-2.5 py-0.5 font-semibold text-[#B76A17]">
                MCP-Powered
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#29231F]">
            Explore by Cuisine
          </h2>
          <Link
            href="/discover"
            className="text-xs font-semibold text-[#D85D12] hover:underline"
          >
            View all
          </Link>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {CUISINE_SHORTCUTS.map((cuisine) => (
            <Link
              key={cuisine}
              href={`/discover?cuisine=${encodeURIComponent(cuisine)}`}
              className="rounded-xl border border-[#F3E9DC] bg-white px-4 py-2 text-sm font-semibold text-[#29231F] transition-colors hover:border-[#F47721] hover:bg-[#F47721]/5 hover:text-[#D85D12]"
            >
              {cuisine}
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#29231F]">
              Popular Sample Kitchens in {selectedCity}
            </h2>
            <p className="text-xs text-[#76675B]">
              Simulated ratings &amp; delivery estimates from the competition dataset.
            </p>
          </div>
          <Link
            href="/discover"
            className="text-xs font-semibold text-[#D85D12] hover:underline"
          >
            Browse all
          </Link>
        </div>

        {featuredLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-56 animate-pulse rounded-2xl border border-[#F3E9DC] bg-white"
              />
            ))}
          </div>
        ) : !featured || featured.items.length === 0 ? (
          <div className="rounded-2xl border border-[#F3E9DC] bg-white p-8 text-center text-sm text-[#76675B]">
            No sample kitchens found for {selectedCity}. Try switching city or{" "}
            <Link href="/discover" className="font-semibold text-[#D85D12] hover:underline">
              browse all restaurants
            </Link>
            .
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(featured?.items || []).map((r) => (
              <Link
                key={r.id}
                href={`/discover/${r.id}`}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#F3E9DC] bg-white transition-all hover:border-[#F47721] hover:shadow-sm"
              >
                <div className="relative h-32 w-full overflow-hidden bg-[#F3E9DC]">
                  <RestaurantImage
                    restaurantId={r.id}
                    cuisine={r.cuisine}
                    alt={`Representative food photography for ${r.cuisine}`}
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#F47721]">
                        {r.cuisine} · {r.city}
                      </span>
                      <h3 className="mt-1 font-display text-lg font-bold text-[#29231F] group-hover:text-[#D85D12]">
                        {r.name}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F5B544]/20 px-2.5 py-0.5 text-xs font-bold text-[#B76A17] tabular-nums">
                      <Star className="h-3 w-3 fill-[#F5B544] text-[#F5B544]" />
                      {r.rating}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[#F3E9DC] pt-3 text-xs font-medium text-[#76675B]">
                    <span className="tabular-nums">{"₹".repeat(r.price_band)}</span>
                    {r.eta && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#F47721]" />
                        ~{r.eta.total_eta_minutes}m simulated ETA
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
