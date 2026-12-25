"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Compass,
  Flame,
  MapPin,
  Menu,
  Package,
  ShoppingBag,
  Sparkles,
  User as UserIcon,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS, useCart, useCurrentUser } from "@/hooks/use-commerce";
import { buildLoginUrl } from "@/lib/auth-redirect";
import { authService } from "@/services/auth";
import { useUIStore } from "@/stores/ui-store";
import { CartContent } from "@/components/cart/CartContent";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { ServiceStatusIndicators } from "@/components/layout/ServiceStatusIndicators";
import { ServiceWakeupModal } from "@/components/layout/ServiceWakeupModal";
import { useServiceHealth } from "@/hooks/use-service-health";

const NAV_ITEMS = [
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/genie", label: "Genie AI", icon: Sparkles },
  { href: "/orders", label: "Orders", icon: Package },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cityUpdating, setCityUpdating] = useState(false);
  const [cityError, setCityError] = useState<string | null>(null);

  const { data: user } = useCurrentUser();
  const { data: cart } = useCart(Boolean(user));
  const { openCart, selectedCity, setSelectedCity, setPendingPrompt } = useUIStore();
  const serviceHealth = useServiceHealth();

  useEffect(() => {
    if (user?.profile?.city) {
      setSelectedCity(user.profile.city);
    }
  }, [user?.profile?.city, setSelectedCity]);

  const city = selectedCity;
  const cartCount = cart?.total_items ?? 0;

  async function handleCityChange(nextCity: string) {
    if (nextCity === selectedCity || cityUpdating) return;
    const prevCity = selectedCity;
    setCityError(null);
    setSelectedCity(nextCity);
    if (!user) return;
    setCityUpdating(true);
    try {
      await authService.updateProfile({ city: nextCity });
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
    } catch (err) {
      setSelectedCity(prevCity);
      setCityError(
        err instanceof Error ? err.message : "Could not update city preference."
      );
    } finally {
      setCityUpdating(false);
    }
  }

  async function handleDemoLogin() {
    await authService.startDemoSession(city);
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });
  }

  async function handleLogout() {
    await authService.logout();
    setPendingPrompt(null);
    qc.setQueryData(QUERY_KEYS.me, null);
    qc.removeQueries({ queryKey: QUERY_KEYS.cart });
    qc.removeQueries({ queryKey: QUERY_KEYS.orders });
    qc.removeQueries({ queryKey: QUERY_KEYS.conversations });
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFCF7] text-[#29231F]">
      <header className="sticky top-0 z-40 border-b border-[#F3E9DC] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-[#29231F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F47721]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F47721] text-white shadow-sm">
                <Flame className="h-5 w-5" />
              </span>
              <span className="font-display text-xl font-bold tracking-tight">
                Twiggy <span className="text-[#F47721]">Genie</span>
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                      active
                        ? "bg-[#F47721]/10 text-[#D85D12]"
                        : "text-[#76675B] hover:bg-[#F3E9DC]/60 hover:text-[#29231F]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ServiceStatusIndicators
              backendStatus={serviceHealth.backendStatus}
              databaseStatus={serviceHealth.databaseStatus}
              lastCheckedAt={serviceHealth.lastCheckedAt}
              onStatusClick={() => {
                if (
                  serviceHealth.backendStatus !== "live" ||
                  serviceHealth.databaseStatus !== "live"
                ) {
                  serviceHealth.openWakeup();
                } else {
                  void serviceHealth.checkNow();
                }
              }}
            />
            <div className="hidden items-center gap-1.5 rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-1.5 text-xs font-medium text-[#29231F] sm:flex">
              <MapPin className="h-3.5 w-3.5 text-[#F47721]" />
              <label htmlFor="city-select" className="sr-only">
                City
              </label>
              <select
                id="city-select"
                value={city}
                disabled={cityUpdating}
                onChange={(e) => void handleCityChange(e.target.value)}
                title={cityError || undefined}
                className="bg-transparent focus:outline-none disabled:opacity-60"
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

            <button
              type="button"
              onClick={openCart}
              aria-label="Open cart"
              className="relative flex items-center gap-1.5 rounded-xl border border-[#F3E9DC] bg-white px-3 py-1.5 text-sm font-semibold text-[#29231F] transition-colors hover:border-[#F47721] hover:text-[#D85D12] lg:hidden"
            >
              <ShoppingBag className="h-4 w-4 text-[#F47721]" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="tabular-nums rounded-full bg-[#F47721] px-1.5 py-0.5 text-xs font-bold text-white">
                  {cartCount}
                </span>
              )}
            </button>

            {user ? (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  href="/profile"
                  className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-[#29231F] hover:bg-[#F3E9DC]/60"
                >
                  <UserIcon className="h-4 w-4 text-[#F47721]" />
                  <span>{user.profile?.full_name || user.email.split("@")[0]}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#76675B] hover:bg-[#F3E9DC]/60"
                >
                  Log out
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  className="rounded-xl border border-[#F47721] px-3.5 py-1.5 text-xs font-semibold text-[#D85D12] transition-colors hover:bg-[#F47721]/10"
                >
                  Try Demo
                </button>
                <Link
                  href={buildLoginUrl(pathname)}
                  className="rounded-xl bg-[#F47721] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#D85D12]"
                >
                  Sign in
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="rounded-xl p-2 text-[#29231F] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#F3E9DC] bg-white px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-1">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#29231F] hover:bg-[#F3E9DC]/60"
                >
                  <Icon className="h-4 w-4 text-[#F47721]" />
                  {label}
                </Link>
              ))}
              {!user ? (
                <div className="mt-2 flex gap-2 border-t border-[#F3E9DC] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleDemoLogin();
                    }}
                    className="flex-1 rounded-xl border border-[#F47721] px-3 py-2 text-xs font-semibold text-[#D85D12]"
                  >
                    Try Demo
                  </button>
                  <Link
                    href={buildLoginUrl(pathname)}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex-1 rounded-xl bg-[#F47721] px-3 py-2 text-center text-xs font-semibold text-white"
                  >
                    Sign in
                  </Link>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleLogout();
                  }}
                  className="mt-2 rounded-xl border border-[#F3E9DC] px-3 py-2 text-left text-xs font-medium text-[#29231F]"
                >
                  Log out ({user.email})
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px]">
        <main className="min-w-0 flex-1">{children}</main>
        <aside
          aria-label="Persistent cart sidebar"
          className="hidden flex-col border-l border-[#F3E9DC] bg-white lg:sticky lg:top-16 lg:flex lg:h-[calc(100vh-4rem)]"
        >
          <div className="flex items-center justify-between border-b border-[#F3E9DC] px-5 py-4">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#F47721]" />
              <h2 className="font-display text-base font-bold text-[#29231F]">
                Your Cart
              </h2>
            </div>
            {cartCount > 0 && (
              <span className="tabular-nums rounded-full bg-[#F47721]/15 px-2.5 py-0.5 text-xs font-bold text-[#D85D12]">
                {cartCount} {cartCount === 1 ? "item" : "items"}
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1">
            <CartContent />
          </div>
        </aside>
      </div>
      <CartDrawer />
      <ServiceWakeupModal
        open={serviceHealth.wakeupOpen}
        backendStatus={serviceHealth.backendStatus}
        databaseStatus={serviceHealth.databaseStatus}
        secondsLeft={serviceHealth.secondsLeft}
        recoveryPhase={serviceHealth.recoveryPhase}
        onRetry={() => void serviceHealth.checkNow({ restartCountdown: true })}
        onDismiss={serviceHealth.dismissWakeup}
      />
    </div>
  );
}
