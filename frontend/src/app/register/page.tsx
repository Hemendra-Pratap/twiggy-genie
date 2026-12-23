"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Flame } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/hooks/use-commerce";
import { buildLoginUrl, getSafeReturnPath } from "@/lib/auth-redirect";
import { authService } from "@/services/auth";

const registerSchema = z
  .object({
    email: z.string().email("Enter a valid email"),
    password: z
      .string()
      .min(8, "Minimum 8 characters")
      .regex(/[A-Za-z]/, "Must include a letter")
      .regex(/[0-9]/, "Must include a digit"),
    confirmPassword: z.string().min(1, "Confirm your password"),
    full_name: z.string().optional(),
    city: z.string().min(1),
    dietary_preference: z.enum(["veg", "jain", "eggetarian", "nonveg", "everything"]),
    default_budget: z.number().int().positive().optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type RegisterForm = z.infer<typeof registerSchema>;

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = getSafeReturnPath(searchParams.get("returnTo"), "/");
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
      await authService.register({
        email: values.email,
        password: values.password,
        full_name: values.full_name,
        city: values.city,
        dietary_preference: values.dietary_preference,
        default_budget: values.default_budget,
      });
      await authService.login({ email: values.email, password: values.password });
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
      router.push(returnTo);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Registration failed");
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className="rounded-2xl border border-[#F3E9DC] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-[#F47721]">
          <Flame className="h-5 w-5" />
          <span className="font-display text-sm font-bold uppercase tracking-wider">
            Twiggy Genie
          </span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-[#29231F]">
          Create Account
        </h1>
        <p className="mt-1 text-xs text-[#76675B]">
          Set your dietary preferences once for every Genie recommendation.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              {...register("full_name")}
              className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              {...register("email")}
              className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-[#C43D32]">{errors.email.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-password" className="block text-xs font-semibold">
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                {...register("password")}
                className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
              />
              {errors.password && (
                <p className="mt-1 text-xs text-[#C43D32]">{errors.password.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-semibold">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                {...register("confirmPassword")}
                className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
              />
              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-[#C43D32]">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-city" className="block text-xs font-semibold">
                City
              </label>
              <select
                id="reg-city"
                {...register("city")}
                className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm"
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
              <label htmlFor="reg-diet" className="block text-xs font-semibold">
                Diet
              </label>
              <select
                id="reg-diet"
                {...register("dietary_preference")}
                className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
                <option value="everything">Everything</option>
              </select>
            </div>
          </div>

          {serverError && (
            <div className="rounded-xl border border-[#C43D32]/25 bg-[#C43D32]/5 p-3 text-xs text-[#C43D32]">
              {serverError}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-[#F47721] py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#D85D12] disabled:opacity-50"
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#76675B]">
          Already have an account?{" "}
          <Link
            href={buildLoginUrl(returnTo)}
            className="font-semibold text-[#D85D12] hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="px-6 py-12 text-sm text-[#76675B]">Loading...</div>}>
      <RegisterFormContent />
    </Suspense>
  );
}
