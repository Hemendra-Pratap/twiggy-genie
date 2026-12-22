"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS, useCurrentUser } from "@/hooks/use-commerce";
import { authService } from "@/services/auth";
import type { DietType } from "@/types/api";

export default function ProfilePage() {
  const qc = useQueryClient();
  const { data: user, isLoading } = useCurrentUser();
  const [fullName, setFullName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [budget, setBudget] = useState("500");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-sm text-[#292D29]/60">
        Loading profile...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-serif-display text-3xl text-[#17452F]">Sign in required</h1>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-md bg-[#246B45] px-5 py-2 text-sm font-medium text-white"
        >
          Sign in
        </Link>
      </div>
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    await authService.updateProfile({
      full_name: fullName || user?.profile?.full_name || null,
      address: address || user?.profile?.address || null,
      city,
      dietary_preference: diet,
      default_budget: Number(budget) || 500,
    });
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
    setSavedMsg("Profile updated.");
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="font-serif-display text-3xl text-[#17452F]">Your Profile</h1>
      <p className="mt-1 text-xs text-[#292D29]/70">{user.email}</p>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="mt-6 space-y-4 rounded-xl border border-[#E5E0D5] bg-white p-6"
      >
        <div>
          <label htmlFor="prof-name" className="block text-xs font-medium">
            Full Name
          </label>
          <input
            id="prof-name"
            type="text"
            defaultValue={user.profile?.full_name || ""}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="prof-addr" className="block text-xs font-medium">
            Default Delivery Address
          </label>
          <input
            id="prof-addr"
            type="text"
            defaultValue={user.profile?.address || ""}
            onChange={(e) => setAddress(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="prof-city" className="block text-xs font-medium">
              City
            </label>
            <select
              id="prof-city"
              defaultValue={user.profile?.city || "Bengaluru"}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-2 py-2 text-sm"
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
            <label htmlFor="prof-diet" className="block text-xs font-medium">
              Diet
            </label>
            <select
              id="prof-diet"
              defaultValue={user.profile?.dietary_preference || "veg"}
              onChange={(e) => setDiet(e.target.value as DietType)}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-2 py-2 text-sm"
            >
              <option value="veg">Vegetarian</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Veg</option>
            </select>
          </div>
          <div>
            <label htmlFor="prof-budget" className="block text-xs font-medium">
              Budget (₹)
            </label>
            <input
              id="prof-budget"
              type="number"
              defaultValue={user.profile?.default_budget || 500}
              onChange={(e) => setBudget(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
            />
          </div>
        </div>

        {savedMsg && (
          <p className="text-xs font-medium text-[#246B45]">{savedMsg}</p>
        )}

        <button
          type="submit"
          className="rounded-md bg-[#246B45] px-5 py-2 text-sm font-medium text-white hover:bg-[#17452F]"
        >
          Save Profile
        </button>
      </form>
    </div>
  );
}
