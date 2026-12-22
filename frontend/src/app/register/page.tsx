"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/hooks/use-commerce";
import { authService } from "@/services/auth";

const registerSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z
    .string()
    .min(8, "Minimum 8 characters")
    .regex(/[A-Za-z]/, "Must include a letter")
    .regex(/[0-9]/, "Must include a digit"),
  full_name: z.string().optional(),
  city: z.string().min(1),
  dietary_preference: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  default_budget: z.number().int().positive().optional(),
});

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { city: "Bengaluru", dietary_preference: "veg", default_budget: 500 },
  });

  async function onSubmit(values: RegisterForm) {
    setServerError(null);
    try {
      await authService.register(values);
      await authService.login({ email: values.email, password: values.password });
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
      router.push("/genie");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Registration failed");
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
        <h1 className="font-serif-display text-3xl text-[#17452F]">Create Account</h1>
        <p className="mt-1 text-xs text-[#292D29]/70">
          Set your dietary preferences once for every Genie recommendation.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-medium">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              {...register("full_name")}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              {...register("email")}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-red-700">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-medium">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              {...register("password")}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-700">{errors.password.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-city" className="block text-xs font-medium">
                City
              </label>
              <select
                id="reg-city"
                {...register("city")}
                className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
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
              <label htmlFor="reg-diet" className="block text-xs font-medium">
                Diet
              </label>
              <select
                id="reg-diet"
                {...register("dietary_preference")}
                className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
          </div>

          {serverError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {serverError}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-[#246B45] py-2.5 text-sm font-medium text-white hover:bg-[#17452F] disabled:opacity-50"
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#292D29]/70">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-[#246B45] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
