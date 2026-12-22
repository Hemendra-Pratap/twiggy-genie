import { apiFetch } from "@/lib/api-client";
import type { DietType, User, UserProfile } from "@/types/api";

export interface RegisterPayload {
  email: string;
  password: string;
  full_name?: string;
  city?: string;
  address?: string;
  dietary_preference?: DietType;
  allergens?: string[];
  default_budget?: number;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ProfileUpdatePayload {
  full_name?: string | null;
  address?: string | null;
  city?: string | null;
  dietary_preference?: DietType | null;
  allergens?: string[] | null;
  default_budget?: number | null;
}

export const authService = {
  register: (payload: RegisterPayload) =>
    apiFetch<User>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: LoginPayload) =>
    apiFetch<{ token_type: string }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  startDemoSession: (city = "Bengaluru") =>
    apiFetch<{ status: string }>("/api/v1/auth/demo", {
      method: "POST",
      body: JSON.stringify({
        diet: "veg",
        allergens: [],
        city,
        budget: 500,
      }),
    }),

  logout: () =>
    apiFetch<{ status: string }>("/api/v1/auth/logout", {
      method: "POST",
    }),

  getMe: () => apiFetch<User>("/api/v1/users/me"),

  updateProfile: (payload: ProfileUpdatePayload) =>
    apiFetch<UserProfile>("/api/v1/users/me/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};
