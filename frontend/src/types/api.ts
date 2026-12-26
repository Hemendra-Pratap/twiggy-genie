export type DietType = "veg" | "jain" | "eggetarian" | "nonveg" | "everything";

export interface UserProfile {
  id: string;
  user_id: string;
  full_name: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  dietary_preference: DietType | null;
  allergens: string[];
  default_budget: number | null;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  is_active: boolean;
  created_at: string;
  profile: UserProfile | null;
}

export interface DeliveryETA {
  prep_minutes: number;
  travel_minutes: number;
  total_eta_minutes: number;
  distance_km: number | null;
  estimation_method: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: string | number;
  open_hours: string;
  is_open: boolean;
  is_orderable: boolean;
  price_band: number;
  eta: DeliveryETA | null;
}

export interface PaginatedRestaurants {
  items: Restaurant[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: string | number;
  eta: DeliveryETA | null;
}

export interface PaginatedMenu {
  restaurant: Restaurant;
  items: Dish[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DishWithRestaurant extends Dish {
  restaurant_name: string;
  restaurant_city: string;
  restaurant_cuisine: string;
  restaurant_rating: string | number;
  restaurant_is_open: boolean;
}

export interface PaginatedDishes {
  items: DishWithRestaurant[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface CartItem {
  id: string;
  dish_id: string;
  dish_name: string;
  unit_price: string | number;
  quantity: number;
  subtotal: string | number;
}

export interface Cart {
  id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  status: string;
  items: CartItem[];
  total_items: number;
  total_amount: string | number;
}

export interface OrderPreviewItem {
  dish_id: string;
  dish_name: string;
  unit_price: string | number;
  quantity: number;
  subtotal: string | number;
}

export interface OrderPreview {
  cart_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: OrderPreviewItem[];
  subtotal: string | number;
  total_amount: string | number;
  eta: DeliveryETA;
  requires_high_value_ack: boolean;
  confirmation_token: string;
  confirmation_expires_at: string;
}

export interface OrderItem {
  id: string;
  dish_id: string | null;
  dish_name_snapshot: string;
  unit_price: number;
  quantity: number;
}

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface Order {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  status: OrderStatus;
  total_amount: number;
  estimated_delivery_minutes: number | null;
  delivery_address: string;
  cancellation_reason: string | null;
  placed_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  out_for_delivery_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  items: OrderItem[];
}

export type ConfirmationState =
  | "IDLE"
  | "CART_MODIFIED"
  | "PREVIEWED"
  | "AWAITING_CONFIRMATION"
  | "ORDER_PLACED";

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls: Array<{ tool: string; result: Record<string, unknown> }> | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  confirmation_state: ConfirmationState;
  requires_high_value_ack: boolean;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: ConversationMessage[];
}

export type SSEEventType =
  | "message_start"
  | "tool_call"
  | "tool_result"
  | "message_delta"
  | "message_complete"
  | "order_status"
  | "error";

export interface SSEEvent {
  event: SSEEventType;
  data: Record<string, unknown>;
}
