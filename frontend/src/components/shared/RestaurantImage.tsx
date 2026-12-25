"use client";

import Image from "next/image";
import { useState } from "react";
import {
  getRestaurantImage,
  RESTAURANT_IMAGE_FALLBACK,
} from "@/lib/restaurant-images";

interface RestaurantImageProps {
  restaurantId: string;
  cuisine?: string | null;
  alt: string;
  className?: string;
  sizes?: string;
}

export function RestaurantImage({
  restaurantId,
  cuisine,
  alt,
  className = "object-cover",
  sizes = "(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw",
}: RestaurantImageProps) {
  const initialSrc = getRestaurantImage(restaurantId, cuisine);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === initialSrc;

  return (
    <Image
      src={failed ? RESTAURANT_IMAGE_FALLBACK : initialSrc}
      alt={alt}
      fill
      sizes={sizes}
      className={className}
      onError={() => {
        if (!failed) setFailedSrc(initialSrc);
      }}
    />
  );
}
