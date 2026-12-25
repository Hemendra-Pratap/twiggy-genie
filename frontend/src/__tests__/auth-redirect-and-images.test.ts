import { describe, expect, it } from "vitest";
import {
  buildLoginUrl,
  buildRegisterUrl,
  getSafeReturnPath,
} from "@/lib/auth-redirect";
import {
  getRestaurantImage,
  RESTAURANT_IMAGE_FALLBACK,
} from "@/lib/restaurant-images";
import { SSEParser } from "@/lib/sse-parser";

describe("auth redirect helper", () => {
  it("preserves safe internal paths and rejects open redirects", () => {
    expect(getSafeReturnPath("/discover/R001")).toBe("/discover/R001");
    expect(getSafeReturnPath("/genie")).toBe("/genie");
    expect(getSafeReturnPath("https://evil.com")).toBe("/");
    expect(getSafeReturnPath("//evil.com")).toBe("/");
    expect(getSafeReturnPath("/login")).toBe("/");
    expect(buildLoginUrl("/discover")).toBe("/login?returnTo=%2Fdiscover");
    expect(buildRegisterUrl("/discover/R001")).toBe(
      "/register?returnTo=%2Fdiscover%2FR001"
    );
  });
});

describe("restaurant image mapping", () => {
  it("maps deterministically by ID and varies across restaurants", () => {
    const img1 = getRestaurantImage("R001", "South Indian");
    const img1Again = getRestaurantImage("R001", "South Indian");
    const img7 = getRestaurantImage("R007", "Desserts");

    expect(img1).toBe(img1Again);
    expect(img7).toBe("/images/restaurants/desserts-1.jpg");
    expect(img7).not.toContain("street-food");
    expect(getRestaurantImage("", null)).toBe(RESTAURANT_IMAGE_FALLBACK);

    const southIndianSet = new Set(
      ["R001", "R002", "R003", "R004", "R005", "R006", "R008", "R009"].map(
        (id) => getRestaurantImage(id, "South Indian")
      )
    );
    expect(southIndianSet.size).toBeGreaterThanOrEqual(3);
  });
});

describe("SSEParser flush", () => {
  it("flushes trailing block without double newline", () => {
    const parser = new SSEParser();
    expect(parser.feed('event: message_delta\ndata: {"text":"hi"}')).toEqual([]);
    expect(parser.flush()).toEqual([
      { event: "message_delta", data: { text: "hi" } },
    ]);
  });
});
