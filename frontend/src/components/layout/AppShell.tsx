"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Compass,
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
import { authService } from "@/services/auth";
import { useUIStore } from "@/stores/ui-store";
import { CartContent } from "@/components/cart/CartContent";
import { CartDrawer } from "@/components/cart/CartDrawer";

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

  const { data: user } = useCurrentUser();
  const { data: cart } = useCart(Boolean(user));
  const { openCart, selectedCity, setSelectedCity } = useUIStore();

  const city = user?.profile?.city || selectedCity;
  const cartCount = cart?.total_items ?? 0;
  const showPersistentCart =
    pathname.startsWith("/discover") || pathname.startsWith("/genie");

  async function handleDemoLogin() {
    await authService.startDemoSession(city);
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.me });
    await qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });
  }

  async function handleLogout() {
    await authService.logout();
    qc.setQueryData(QUERY_KEYS.me, null);
    qc.removeQueries({ queryKey: QUERY_KEYS.cart });
    qc.removeQueries({ queryKey: QUERY_KEYS.orders });
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-[#E5E0D5] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-[#17452F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#246B45]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#246B45] text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <span className="font-serif-display text-xl tracking-tight">
                Twiggy Genie
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-[#246B45]/10 text-[#17452F]"
                        : "text-[#292D29]/75 hover:bg-[#F8F6F0] hover:text-[#17452F]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-1.5 rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-2.5 py-1.5 text-xs font-medium text-[#292D29] sm:flex">
              <MapPin className="h-3.5 w-3.5 text-[#246B45]" />
              <label htmlFor="city-select" className="sr-only">
                City
              </label>
              <select
                id="city-select"
                value={city}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="bg-transparent focus:outline-none"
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
              className="relative flex items-center gap-1.5 rounded-md border border-[#E5E0D5] bg-white px-3 py-1.5 text-sm font-medium text-[#292D29] transition-colors hover:border-[#246B45] hover:text-[#17452F]"
            >
              <ShoppingBag className="h-4 w-4 text-[#246B45]" />
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="tabular-nums rounded-full bg-[#246B45] px-1.5 py-0.5 text-xs font-semibold text-white">
                  {cartCount}
                </span>
              )}
            </button>

            {user ? (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  href="/profile"
                  className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-[#292D29] hover:bg-[#F8F6F0]"
                >
                  <UserIcon className="h-4 w-4 text-[#246B45]" />
                  <span>{user.profile?.full_name || user.email.split("@")[0]}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#292D29]/70 hover:bg-[#F8F6F0]"
                >
                  Log out
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  className="rounded-md border border-[#246B45] px-3 py-1.5 text-xs font-medium text-[#246B45] transition-colors hover:bg-[#246B45]/5"
                >
                  Try Demo
                </button>
                <Link
                  href="/login"
                  className="rounded-md bg-[#246B45] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#17452F]"
                >
                  Sign in
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="rounded-md p-2 text-[#292D29] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#E5E0D5] bg-white px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-1">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-[#292D29] hover:bg-[#F8F6F0]"
                >
                  <Icon className="h-4 w-4 text-[#246B45]" />
                  {label}
                </Link>
              ))}
              {!user ? (
                <div className="mt-2 flex gap-2 border-t border-[#E5E0D5] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleDemoLogin();
                    }}
                    className="flex-1 rounded-md border border-[#246B45] px-3 py-2 text-xs font-medium text-[#246B45]"
                  >
                    Try Demo
                  </button>
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex-1 rounded-md bg-[#246B45] px-3 py-2 text-center text-xs font-medium text-white"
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
                  className="mt-2 rounded-md border border-[#E5E0D5] px-3 py-2 text-left text-xs font-medium text-[#292D29]"
                >
                  Log out ({user.email})
                </button>
              )}
            </nav>
          </div>
        )}
      </header>

      <div className="flex flex-1">
        <main className="min-w-0 flex-1">{children}</main>
        {showPersistentCart && (
          <aside
            aria-label="Persistent cart sidebar"
            className="hidden w-[360px] shrink-0 flex-col border-l border-[#E5E0D5] bg-white lg:sticky lg:top-16 lg:flex lg:h-[calc(100vh-4rem)]"
          >
            <div className="flex items-center gap-2 border-b border-[#E5E0D5] px-5 py-3.5">
              <ShoppingBag className="h-4 w-4 text-[#246B45]" />
              <h2 className="font-serif-display text-lg text-[#17452F]">
                Your Cart
              </h2>
              {cartCount > 0 && (
                <span className="tabular-nums rounded-full bg-[#246B45]/10 px-2 py-0.5 text-xs font-semibold text-[#17452F]">
                  {cartCount}
                </span>
              )}
            </div>
            <div className="min-h-0 flex-1">
              <CartContent />
            </div>
          </aside>
        )}
      </div>
      <CartDrawer />
    </div>
  );
}
