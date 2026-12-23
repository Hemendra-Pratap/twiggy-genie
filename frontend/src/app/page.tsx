"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Compass, Send, ShieldCheck, Sparkles, Utensils } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS, useCurrentUser } from "@/hooks/use-commerce";
import { authService } from "@/services/auth";
import { useUIStore } from "@/stores/ui-store";

const SUGGESTED_PROMPTS = [
  "Find Jain-friendly dinner under ₹500.",
  "Show me the best vegetarian restaurants nearby.",
  "I want something spicy and affordable.",
  "Find paneer dishes without peanuts.",
  "Help me choose dinner for two.",
];

export default function HomePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: user } = useCurrentUser();
  const { selectedCity, setPendingPrompt } = useUIStore();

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
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
      <div className="grid items-center gap-12 lg:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E5E0D5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#17452F]">
            <Sparkles className="h-3.5 w-3.5 text-[#D99A38]" />
            Editorial AI Food Concierge · Sample Dataset · 6 Cities · 120 Demo Kitchens
          </div>

          <h1 className="font-serif-display text-4xl leading-tight tracking-tight text-[#17452F] sm:text-5xl lg:text-6xl">
            Your food. Your mood. Your Genie.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-[#292D29]/80 sm:text-lg">
            Tell Genie what you&apos;re craving. Explore our synthetic demo dataset of
            120 kitchens and 3,000 dishes—with server-enforced dietary guardrails and
            simulated availability &amp; delivery ETAs.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handlePromptSubmit(prompt);
            }}
            className="rounded-xl border border-[#E5E0D5] bg-white p-2 shadow-sm focus-within:border-[#246B45]"
          >
            <div className="flex items-center gap-2">
              <label htmlFor="hero-genie-input" className="sr-only">
                Ask Genie what you are craving
              </label>
              <input
                id="hero-genie-input"
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g., Order something spicy under ₹300 without peanuts..."
                className="flex-1 bg-transparent px-3 py-2.5 text-sm text-[#292D29] placeholder:text-[#292D29]/45 focus:outline-none sm:text-base"
              />
              <button
                type="submit"
                disabled={submitting || !prompt.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#246B45] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#17452F] disabled:opacity-50"
              >
                <span>{submitting ? "Starting..." : "Ask Genie"}</span>
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            <p className="text-xs font-medium uppercase tracking-wider text-[#292D29]/55">
              Try asking Genie
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_PROMPTS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => void handlePromptSubmit(item)}
                  className="rounded-lg border border-[#E5E0D5] bg-white px-3 py-1.5 text-xs font-medium text-[#292D29] transition-colors hover:border-[#246B45] hover:text-[#17452F]"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              href="/discover"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#246B45] hover:text-[#17452F]"
            >
              <Compass className="h-4 w-4" />
              Browse all 120 restaurants
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </motion.div>

        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm space-y-6">
            <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#17452F] p-6 text-white flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                  MCP Demo Commerce
                </span>
                <Utensils className="h-5 w-5 text-[#D99A38]" />
              </div>
              <div>
                <p className="font-serif-display text-2xl leading-snug">
                  Sample menus across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai &amp; Pune.
                </p>
                <p className="mt-2 text-xs text-white/75">
                  3,000 sample dishes · Simulated availability, ratings &amp; ETAs
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border border-[#E5E0D5] bg-[#F8F6F0] p-3.5">
                <ShieldCheck className="h-4 w-4 text-[#246B45]" />
                <p className="mt-2 font-semibold text-[#17452F]">
                  Allergen Guardrails
                </p>
                <p className="mt-0.5 text-xs text-[#292D29]/70">
                  Server-enforced veg, Jain &amp; allergen safety.
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E0D5] bg-[#F8F6F0] p-3.5">
                <Sparkles className="h-4 w-4 text-[#D99A38]" />
                <p className="mt-2 font-semibold text-[#17452F]">
                  Explicit Confirmation
                </p>
                <p className="mt-0.5 text-xs text-[#292D29]/70">
                  Preview totals &amp; ETA before any order is placed.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
