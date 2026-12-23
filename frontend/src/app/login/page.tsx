"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Flame } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/hooks/use-commerce";
import { buildRegisterUrl, getSafeReturnPath } from "@/lib/auth-redirect";
import { authService } from "@/services/auth";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = getSafeReturnPath(searchParams.get("returnTo"), "/");
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  async function onSubmit(values: LoginForm) {
    setServerError(null);
    try {
      await authService.login(values);
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
      router.push(returnTo);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Login failed");
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl border border-[#F3E9DC] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-[#F47721]">
          <Flame className="h-5 w-5" />
          <span className="font-display text-sm font-bold uppercase tracking-wider">
            Twiggy Genie
          </span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-[#29231F]">
          Welcome back
        </h1>
        <p className="mt-1 text-xs text-[#76675B]">
          Access your dietary profile, persistent cart, and Genie conversations.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              {...register("email")}
              className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-[#C43D32]">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                {...register("password")}
                className="w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 pr-10 text-sm focus:border-[#F47721] focus:outline-none"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-2.5 text-[#76675B] hover:text-[#29231F]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-[#C43D32]">{errors.password.message}</p>
            )}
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
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#76675B]">
          New to Twiggy Genie?{" "}
          <Link
            href={buildRegisterUrl(returnTo)}
            className="font-semibold text-[#D85D12] hover:underline"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="px-6 py-12 text-sm text-[#76675B]">Loading...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}
