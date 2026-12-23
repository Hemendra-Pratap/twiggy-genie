"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ShoppingBag, X } from "lucide-react";
import { useUIStore } from "@/stores/ui-store";
import { CartContent } from "@/components/cart/CartContent";

export function CartDrawer() {
  const { isCartOpen, closeCart } = useUIStore();

  return (
    <AnimatePresence>
      {isCartOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCart}
            className="fixed inset-0 z-50 bg-[#292D29]/40 backdrop-blur-[1px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            aria-label="Shopping cart"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[#E5E0D5] bg-[#FFFFFF] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E0D5] px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-[#246B45]" />
                <h2 className="font-serif-display text-xl text-[#17452F]">
                  Your Cart
                </h2>
              </div>
              <button
                type="button"
                onClick={closeCart}
                aria-label="Close cart"
                className="rounded-md p-1.5 text-[#292D29]/70 hover:bg-[#F8F6F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <CartContent onNavigate={closeCart} />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
