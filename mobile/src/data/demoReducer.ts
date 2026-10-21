import { cartTotal } from "../lib/domain";
import {
  courses,
  listings,
  lostItems,
  posts,
  profile,
  trips,
  vendors,
} from "./fixtures";
import {
  Listing,
  LocalState,
  LostItem,
  MenuItem,
  Order,
  Post,
  Profile,
  Trip,
} from "./types";
export const initialState: LocalState = {
  version: 1,
  profile,
  courses,
  posts,
  listings,
  trips,
  lost_found: lostItems,
  cart: [],
  orders: [],
  votes: {},
  registrations: [],
  joined_trips: [],
  saved: [],
  attendance_logs: {},
  chats: {},
  notifications_read: false,
  onboarded: false,
  leaves: [],
};
export type Action =
  | { type: "hydrate"; state: LocalState }
  | { type: "profile"; profile: Profile }
  | { type: "cart"; item: MenuItem; delta: number }
  | { type: "clearCart" }
  | { type: "checkout"; id: string; now: string }
  | { type: "tick"; now: number }
  | { type: "cancelOrder"; id: string }
  | { type: "completeOrder"; id: string }
  | { type: "vote"; id: string; value: number }
  | {
      type: "toggle";
      key: "registrations" | "joined_trips" | "saved";
      id: string;
    }
  | { type: "attendance"; id: string; date: string; mark: "present" | "absent" }
  | { type: "post"; post: Post }
  | {
      type: "comment";
      id: string;
      author: string;
      body: string;
      commentId: string;
    }
  | { type: "chat"; id: string; author: string; body: string }
  | { type: "read" }
  | { type: "onboard"; value: boolean }
  | { type: "leave"; text: string; now: string }
  | { type: "listing"; listing: Listing }
  | { type: "trip"; trip: Trip }
  | { type: "lostItem"; item: LostItem }
  | { type: "sold"; id: string }
  | { type: "resolveLost"; id: string }
  | { type: "cancelTrip"; id: string }
  | { type: "reset" };
export function reducer(state: LocalState, action: Action): LocalState {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "profile":
      return { ...state, profile: action.profile };
    case "clearCart":
      return { ...state, cart: [] };
    case "cart": {
      if (
        !action.item.is_available ||
        !vendors.find((v) => v.id === action.item.vendor_id)?.is_open
      )
        return state;
      if (
        state.cart.length &&
        state.cart[0].vendor_id !== action.item.vendor_id
      )
        return state;
      const current = state.cart.find((x) => x.id === action.item.id);
      const quantity = Math.min(20, (current?.quantity ?? 0) + action.delta);
      const cart = state.cart.filter((x) => x.id !== action.item.id);
      if (quantity > 0) cart.push({ ...action.item, quantity });
      return { ...state, cart };
    }
    case "checkout": {
      if (!state.cart.length) return state;
      const vendor = vendors.find((v) => v.id === state.cart[0].vendor_id);
      if (!vendor?.is_open || state.cart.some((l) => !l.is_available))
        return state;
      const order: Order = {
        id: action.id,
        short_code: `FD-${String(state.orders.length + 4821)}`,
        vendor_name: vendor.name,
        status: "placed",
        total_paise: cartTotal(state.cart),
        created_at: action.now,
        items: state.cart.map((l) => ({
          name_snapshot: l.name,
          price_paise: l.price_paise,
          quantity: l.quantity,
        })),
      };
      return { ...state, cart: [], orders: [order, ...state.orders] };
    }
    case "tick": {
      let changed = false;
      const orders = state.orders.map((o) => {
        if (["cancelled", "completed", "ready"].includes(o.status)) return o;
        const seconds = (action.now - Date.parse(o.created_at)) / 1000;
        const status =
          seconds >= 30
            ? "ready"
            : seconds >= 16
              ? "preparing"
              : seconds >= 7
                ? "accepted"
                : "placed";
        if (status === o.status) return o;
        changed = true;
        return { ...o, status } as Order;
      });
      return changed ? { ...state, orders } : state;
    }
    case "cancelOrder":
      return {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.id && ["placed", "accepted"].includes(o.status)
            ? { ...o, status: "cancelled" }
            : o,
        ),
      };
    case "completeOrder":
      return {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.id && o.status === "ready"
            ? { ...o, status: "completed" }
            : o,
        ),
      };
    case "vote":
      return {
        ...state,
        votes: {
          ...state.votes,
          [action.id]:
            state.votes[action.id] === action.value ? 0 : action.value,
        },
      };
    case "toggle": {
      const included = state[action.key].includes(action.id);
      if (action.key === "joined_trips" && !included) {
        const trip = state.trips.find((t) => t.id === action.id);
        if (
          !trip ||
          trip.owned ||
          trip.cancelled ||
          (trip.departs_at && Date.parse(trip.departs_at) <= Date.now()) ||
          trip.members_count >= trip.seats_total
        )
          return state;
      }
      return {
        ...state,
        [action.key]: included
          ? state[action.key].filter((x) => x !== action.id)
          : [...state[action.key], action.id],
      };
    }
    case "attendance": {
      const key = `${action.id}:${action.date}`;
      const previous = state.attendance_logs[key];
      if (previous === action.mark) return state;
      return {
        ...state,
        attendance_logs: { ...state.attendance_logs, [key]: action.mark },
        courses: state.courses.map((c) =>
          c.id !== action.id
            ? c
            : {
                ...c,
                total: c.total + (previous ? 0 : 1),
                attended:
                  c.attended -
                  (previous === "present" ? 1 : 0) +
                  (action.mark === "present" ? 1 : 0),
              },
        ),
      };
    }
    case "post":
      return { ...state, posts: [action.post, ...state.posts] };
    case "comment":
      return {
        ...state,
        posts: state.posts.map((p) =>
          p.id === action.id
            ? {
                ...p,
                comments: [
                  ...p.comments,
                  {
                    id: action.commentId,
                    author: action.author,
                    body: action.body,
                  },
                ],
              }
            : p,
        ),
      };
    case "chat":
      return {
        ...state,
        chats: {
          ...state.chats,
          [action.id]: [
            ...(state.chats[action.id] ?? []),
            { author: action.author, body: action.body },
          ],
        },
      };
    case "read":
      return { ...state, notifications_read: true };
    case "onboard":
      return { ...state, onboarded: action.value };
    case "leave":
      return {
        ...state,
        leaves: [
          { text: action.text, created_at: action.now },
          ...state.leaves,
        ],
      };
    case "listing":
      return { ...state, listings: [action.listing, ...state.listings] };
    case "trip":
      return { ...state, trips: [action.trip, ...state.trips] };
    case "lostItem":
      return { ...state, lost_found: [action.item, ...state.lost_found] };
    case "sold":
      return {
        ...state,
        listings: state.listings.map((x) =>
          x.id === action.id && x.owned ? { ...x, sold: true } : x,
        ),
      };
    case "resolveLost":
      return {
        ...state,
        lost_found: state.lost_found.map((x) =>
          x.id === action.id && x.owned ? { ...x, resolved: true } : x,
        ),
      };
    case "cancelTrip":
      return {
        ...state,
        trips: state.trips.map((x) =>
          x.id === action.id && x.owned ? { ...x, cancelled: true } : x,
        ),
        joined_trips: state.joined_trips.filter((x) => x !== action.id),
      };
    case "reset":
      return { ...initialState, onboarded: true };
  }
}
