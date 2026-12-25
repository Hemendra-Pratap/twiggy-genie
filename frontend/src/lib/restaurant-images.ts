export const RESTAURANT_IMAGE_FALLBACK = "/images/cuisine-indian-spread.jpg";

export const CUISINE_IMAGE_POOLS: Record<string, readonly string[]> = {
  "South Indian": [
    "/images/restaurants/south-indian-1.jpg",
    "/images/restaurants/south-indian-2.jpg",
    "/images/cuisine-indian-spread.jpg",
    "/images/restaurants/healthy-1.jpg",
  ],
  "North Indian": [
    "/images/cuisine-indian-spread.jpg",
    "/images/restaurants/north-indian-2.jpg",
    "/images/restaurants/biryani-1.jpg",
    "/images/restaurants/biryani-2.jpg",
  ],
  "Street Food": [
    "/images/hero-street-food.jpg",
    "/images/restaurants/street-food-2.jpg",
    "/images/restaurants/south-indian-2.jpg",
    "/images/restaurants/north-indian-2.jpg",
  ],
  Biryani: [
    "/images/restaurants/biryani-1.jpg",
    "/images/restaurants/biryani-2.jpg",
    "/images/restaurants/north-indian-2.jpg",
    "/images/cuisine-indian-spread.jpg",
  ],
  Chinese: [
    "/images/restaurants/chinese-1.jpg",
    "/images/restaurants/chinese-2.jpg",
    "/images/restaurants/street-food-2.jpg",
    "/images/restaurants/healthy-2.jpg",
  ],
  Healthy: [
    "/images/restaurants/healthy-1.jpg",
    "/images/restaurants/healthy-2.jpg",
    "/images/restaurants/south-indian-1.jpg",
    "/images/cuisine-indian-spread.jpg",
  ],
  Desserts: [
    "/images/restaurants/desserts-1.jpg",
  ],
  Seafood: [
    "/images/restaurants/seafood-1.jpg",
    "/images/restaurants/seafood-2.jpg",
    "/images/restaurants/south-indian-2.jpg",
    "/images/restaurants/biryani-2.jpg",
  ],
};

export const ALL_RESTAURANT_IMAGES: readonly string[] = [
  "/images/restaurants/south-indian-1.jpg",
  "/images/restaurants/south-indian-2.jpg",
  "/images/cuisine-indian-spread.jpg",
  "/images/restaurants/north-indian-2.jpg",
  "/images/hero-street-food.jpg",
  "/images/restaurants/street-food-2.jpg",
  "/images/restaurants/biryani-1.jpg",
  "/images/restaurants/biryani-2.jpg",
  "/images/restaurants/chinese-1.jpg",
  "/images/restaurants/chinese-2.jpg",
  "/images/restaurants/healthy-1.jpg",
  "/images/restaurants/healthy-2.jpg",
  "/images/restaurants/desserts-1.jpg",
  "/images/restaurants/seafood-1.jpg",
  "/images/restaurants/seafood-2.jpg",
];

function hashRestaurantId(restaurantId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < restaurantId.length; i += 1) {
    hash ^= restaurantId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministic, cuisine-appropriate image selection keyed by restaurant ID.
 * Returns the exact same local asset across Home, Discover, and Restaurant Detail.
 */
export function getRestaurantImage(
  restaurantId: string,
  cuisine?: string | null
): string {
  if (!restaurantId) return RESTAURANT_IMAGE_FALLBACK;
  const pool =
    (cuisine && CUISINE_IMAGE_POOLS[cuisine]) || ALL_RESTAURANT_IMAGES;
  if (pool.length === 0) return RESTAURANT_IMAGE_FALLBACK;
  const hash = hashRestaurantId(`${restaurantId}:${cuisine || ""}`);
  return pool[hash % pool.length] || RESTAURANT_IMAGE_FALLBACK;
}
