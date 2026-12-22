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

const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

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
      router.push("/genie");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Login failed");
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
        <h1 className="font-serif-display text-3xl text-[#17452F]">Sign in</h1>
        <p className="mt-1 text-xs text-[#292D29]/70">
          Access your dietary profile, cart, and Genie conversations.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              {...register("email")}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm focus:border-[#246B45] focus:outline-none"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-red-700">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              {...register("password")}
              className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm focus:border-[#246B45] focus:outline-none"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-700">{errors.password.message}</p>
            )}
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
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#292D29]/70">
          New to Twiggy Genie?{" "}
          <Link href="/register" className="font-semibold text-[#246B45] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
