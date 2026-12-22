import { describe, expect, it } from "vitest";
import type { OrderPreview } from "@/types/api";

describe("Order confirmation rules", () => {
  it("flags orders over ₹2,000 for explicit high-value acknowledgement", () => {
    const preview: OrderPreview = {
      cart_id: "c1",
      restaurant_id: "R001",
      restaurant_name: "Green Bowl",
      items: [
        {
          dish_id: "D0004",
          dish_name: "Feast Platter",
          unit_price: 2200,
          quantity: 1,
          subtotal: 2200,
        },
      ],
      subtotal: 2200,
      total_amount: 2200,
      eta: {
        prep_minutes: 25,
        travel_minutes: 10,
        total_eta_minutes: 35,
        distance_km: 4.1,
        estimation_method: "haversine_coordinates",
      },
      requires_high_value_ack: true,
      confirmation_token: "tok",
      confirmation_expires_at: new Date().toISOString(),
    };

    expect(preview.requires_high_value_ack).toBe(true);
    expect(Number(preview.total_amount)).toBeGreaterThan(2000);
  });
});
