import { apiFetch } from "@/lib/api-client";
import type {
  PaginatedDishes,
  PaginatedMenu,
  PaginatedRestaurants,
  Restaurant,
} from "@/types/api";

export interface RestaurantQueryParams {
  city?: string;
  cuisine?: string;
  veg_available?: boolean;
  price_band?: number;
  min_rating?: number;
  is_open?: boolean;
  q?: string;
  user_city?: string;
  page?: number;
  page_size?: number;
}

export interface DishQueryParams {
  city?: string;
  cuisine?: string;
  q?: string;
  veg_available?: boolean;
  veg_type?: "veg" | "egg" | "nonveg";
  jain_friendly?: boolean;
  is_open?: boolean;
  price_band?: number;
  min_rating?: number;
  max_price?: number;
  user_city?: string;
  page?: number;
  page_size?: number;
}

export interface MenuQueryParams {
  veg_type?: "veg" | "egg" | "nonveg";
  jain_friendly?: boolean;
  exclude_allergens?: string[];
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  page?: number;
  page_size?: number;
}

function buildQuery(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      value.forEach((v) => sp.append(key, String(v)));
    } else {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const restaurantService = {
  list: (params: RestaurantQueryParams = {}) =>
    apiFetch<PaginatedRestaurants>(
      `/api/v1/restaurants${buildQuery(params as Record<string, unknown>)}`
    ),

  listDishes: (params: DishQueryParams = {}) =>
    apiFetch<PaginatedDishes>(
      `/api/v1/dishes${buildQuery(params as Record<string, unknown>)}`
    ),

  getById: (id: string, userCity?: string) =>
    apiFetch<Restaurant>(
      `/api/v1/restaurants/${encodeURIComponent(id)}${buildQuery({ user_city: userCity })}`
    ),

  getMenu: (id: string, params: MenuQueryParams = {}) =>
    apiFetch<PaginatedMenu>(
      `/api/v1/restaurants/${encodeURIComponent(id)}/menu${buildQuery(params as Record<string, unknown>)}`
    ),
};
