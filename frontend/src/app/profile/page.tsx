"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS, useCurrentUser } from "@/hooks/use-commerce";
import { authService } from "@/services/auth";
import { useUIStore } from "@/stores/ui-store";
import type { DietType } from "@/types/api";

const ALLERGEN_OPTIONS = [
  "dairy",
  "gluten",
  "peanut",
  "soy",
  "tree_nut",
  "egg",
  "shellfish",
];

export default function ProfilePage() {
  const qc = useQueryClient();
  const { data: user, isLoading } = useCurrentUser();
  const { setSelectedCity } = useUIStore();
  const [fullName, setFullName] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [diet, setDiet] = useState<DietType | null>(null);
  const [allergens, setAllergens] = useState<string[] | null>(null);
  const [budget, setBudget] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  if (isLoading) {
    return <div className="px-6 py-12 text-sm text-[#76675B]">Loading profile...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-extrabold text-[#29231F]">
          Sign in required
        </h1>
        <Link
          href="/login?returnTo=%2Fprofile"
          className="mt-4 inline-block rounded-xl bg-[#F47721] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Sign in
        </Link>
      </div>
    );
  }

  const effectiveCity = city ?? user.profile?.city ?? "Bengaluru";
  const effectiveDiet = diet ?? user.profile?.dietary_preference ?? "veg";
  const effectiveAllergens = allergens ?? user.profile?.allergens ?? [];
  const effectiveBudget = budget ?? String(user.profile?.default_budget ?? 500);

  function toggleAllergen(al: string) {
    setAllergens(
      effectiveAllergens.includes(al)
        ? effectiveAllergens.filter((a) => a !== al)
        : [...effectiveAllergens, al]
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    await authService.updateProfile({
      full_name: fullName ?? user?.profile?.full_name ?? null,
      address: address ?? user?.profile?.address ?? null,
      city: effectiveCity,
      dietary_preference: effectiveDiet,
      allergens: effectiveAllergens,
      default_budget: Number(effectiveBudget) || 500,
    });
    setSelectedCity(effectiveCity);
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
    setSavedMsg("Profile updated.");
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="font-display text-3xl font-extrabold text-[#29231F]">
        Your Profile
      </h1>
      <p className="mt-1 text-xs text-[#76675B]">{user.email}</p>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="mt-6 space-y-4 rounded-2xl border border-[#F3E9DC] bg-white p-6"
      >
        <div>
          <label htmlFor="prof-name" className="block text-xs font-semibold">
            Full Name
          </label>
          <input
            id="prof-name"
            type="text"
            defaultValue={user.profile?.full_name || ""}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="prof-addr" className="block text-xs font-semibold">
            Default Delivery Address
          </label>
          <input
            id="prof-addr"
            type="text"
            defaultValue={user.profile?.address || ""}
            onChange={(e) => setAddress(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="prof-city" className="block text-xs font-semibold">
              City
            </label>
            <select
              id="prof-city"
              value={effectiveCity}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-2.5 py-2 text-sm"
            >
              {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                )
              )}
            </select>
          </div>
          <div>
            <label htmlFor="prof-diet" className="block text-xs font-semibold">
              Diet
            </label>
            <select
              id="prof-diet"
              value={effectiveDiet}
              onChange={(e) => setDiet(e.target.value as DietType)}
              className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-2.5 py-2 text-sm"
            >
              <option value="veg">Vegetarian</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Veg</option>
              <option value="everything">Everything</option>
            </select>
          </div>
          <div>
            <label htmlFor="prof-budget" className="block text-xs font-semibold">
              Budget (₹)
            </label>
            <input
              id="prof-budget"
              type="number"
              value={effectiveBudget}
              onChange={(e) => setBudget(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold">Excluded Allergens</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {ALLERGEN_OPTIONS.map((al) => {
              const active = effectiveAllergens.includes(al);
              return (
                <button
                  key={al}
                  type="button"
                  onClick={() => toggleAllergen(al)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    active
                      ? "border-[#F47721] bg-[#F47721] text-white"
                      : "border-[#F3E9DC] bg-[#FFFCF7] text-[#29231F] hover:border-[#F47721]"
                  }`}
                >
                  {al.replace("_", " ")}
                </button>
              );
            })}
          </div>
        </div>

        {savedMsg && (
          <p className="text-xs font-semibold text-[#287A50]">{savedMsg}</p>
        )}

        <button
          type="submit"
          className="rounded-xl bg-[#F47721] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#D85D12]"
        >
          Save Profile
        </button>
      </form>
    </div>
  );
}
