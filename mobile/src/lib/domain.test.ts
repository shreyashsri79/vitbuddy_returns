import { strict as assert } from "node:assert";
import { test } from "node:test";
import { initialState, reducer } from "../data/demoReducer";
import { groupFoodCart } from "./foodCart";
import { menu, vendors } from "../data/fixtures";
import { attendance, cartTotal, gradeTarget, mealNow, money } from "./domain";

test("money uses integer paise and preserves sub-rupee values", () => {
  assert.equal(money(18500), "₹185");
  assert.equal(money(105), "₹1.05");
  assert.equal(money(0), "₹0");
  assert.throws(() => money(10.5));
  assert.equal(
    cartTotal([
      { price_paise: 6000, quantity: 2 },
      { price_paise: 4000, quantity: 1 },
    ]),
    16000,
  );
  assert.throws(() => cartTotal([{ price_paise: 100, quantity: -1 }]));
});
test("attendance safeguards match the API example and exact 75% boundary", () => {
  const example = attendance(21, 26);
  assert.equal(example.can_skip, 2);
  assert.equal(example.must_attend, 0);
  assert.ok(Math.abs(example.percentage - 80.769230769) < 0.0001);
  assert.equal(attendance(18, 25).must_attend, 3);
  assert.equal(attendance(3, 4).can_skip, 0);
  assert.equal(attendance(0, 0).must_attend, 0);
  for (let total = 1; total < 60; total++)
    for (let attended = 0; attended <= total; attended++) {
      const result = attendance(attended, total);
      if (result.must_attend > 0) {
        assert.ok(
          (attended + result.must_attend) / (total + result.must_attend) >=
            0.75,
        );
        assert.ok(
          (attended + result.must_attend - 1) /
            (total + result.must_attend - 1) <
            0.75,
        );
      } else {
        assert.ok(attended / (total + result.can_skip) >= 0.75);
        assert.ok(attended / (total + result.can_skip + 1) < 0.75);
      }
    }
});
test("meal selection respects India time, service boundaries, and next-day rollover", () => {
  assert.equal(mealNow(new Date("2026-10-21T06:30:00Z")).key, "lunch");
  assert.equal(mealNow(new Date("2026-10-21T06:30:00Z")).live, true);
  assert.equal(mealNow(new Date("2026-10-21T08:30:00Z")).key, "snacks");
  const afterDinner = mealNow(new Date("2026-10-21T15:30:00Z"));
  assert.equal(afterDinner.key, "breakfast");
  assert.equal(afterDinner.tomorrow, true);
  assert.equal(afterDinner.day, "Thursday");
  assert.equal(mealNow(new Date("2026-10-21T02:00:00Z")).live, true);
});
test("grade targets handle completed, impossible, and already-met targets", () => {
  assert.deepEqual(gradeTarget(43, 40, 80), {
    required: 92.5,
    achievable: true,
  });
  assert.equal(gradeTarget(43, 40, 90).achievable, false);
  assert.deepEqual(gradeTarget(85, 0, 80), { required: 0, achievable: true });
  assert.equal(gradeTarget(40, 0, 80).achievable, false);
});
test("daily attendance is an upsert and changing a mark reverses the previous choice", () => {
  const a = {
    type: "attendance" as const,
    id: "c1",
    date: "2026-10-21",
    mark: "present" as const,
  };
  const present = reducer(initialState, a);
  assert.equal(present.courses[0].total, 27);
  assert.equal(present.courses[0].attended, 23);
  assert.equal(reducer(present, a), present);
  const absent = reducer(present, { ...a, mark: "absent" });
  assert.equal(absent.courses[0].total, 27);
  assert.equal(absent.courses[0].attended, 22);
  assert.equal(initialState.courses[0].total, 26);
});
test("planning cart never submits checkout, including from a restored cart", () => {
  const restored = { ...initialState, cart: [{ ...menu[0], quantity: 2 }] };
  const result = reducer(restored, {
    type: "checkout",
    id: "test-order",
    now: "2026-10-21T10:00:00Z",
  });
  assert.equal(result, restored);
  assert.equal(result.orders.length, 0);
});

test("universal cart combines shops, groups totals, caps quantities and removes empty lines", () => {
  let state = reducer(initialState, { type: "cart", item: menu[0], delta: 2 });
  state = reducer(state, { type: "cart", item: menu[5], delta: 1 });
  state = reducer(state, { type: "cart", item: menu[1], delta: 1 });
  assert.equal(state.cart.length, 3);
  const groups = groupFoodCart(state.cart, vendors);
  assert.deepEqual(
    groups.map((g) => [g.vendor_id, g.items.length, g.subtotal_paise]),
    [
      ["v2", 1, 6000],
      ["v1", 2, 14000],
    ],
  );
  assert.equal(cartTotal(state.cart), 20000);
  assert.deepEqual(
    reducer(initialState, { type: "hydrate", state }).cart,
    state.cart,
  );
  assert.equal(
    reducer(state, { type: "cart", item: menu[4], delta: 1 }),
    state,
  );
  assert.equal(
    reducer(state, { type: "cart", item: menu[0], delta: NaN }),
    state,
  );
  state = reducer(state, { type: "cart", item: menu[0], delta: 30 });
  assert.equal(state.cart[0].quantity, 20);
  state = reducer(state, { type: "cart", item: menu[5], delta: -1 });
  assert.equal(groupFoodCart(state.cart, vendors).length, 1);
  assert.equal(reducer(state, { type: "clearCart" }).cart.length, 0);
});

test("old profiles default to hosteler and day scholar selection survives hydration", () => {
  const { residence_type, ...legacy } = initialState.profile;
  void residence_type;
  const oldState = { ...initialState, profile: legacy } as typeof initialState;
  assert.equal(
    reducer(initialState, { type: "hydrate", state: oldState }).profile
      .residence_type,
    "hosteler",
  );
  const dayScholar = reducer(initialState, {
    type: "profile",
    profile: {
      ...initialState.profile,
      residence_type: "day_scholar",
      hostel_block: "",
      room_no: "",
    },
  });
  assert.equal(
    reducer(initialState, { type: "hydrate", state: dayScholar }).profile
      .residence_type,
    "day_scholar",
  );
});

test("rupee entry parses decimal strings without float multiplication", async () => {
  const { parseRupees } = await import("./domain");
  assert.equal(parseRupees("650.05"), 65005);
  assert.equal(parseRupees("0.29"), 29);
  assert.equal(parseRupees("0"), 0);
  for (const invalid of ["-1", "1.001", "NaN", "1e3", ""])
    assert.equal(parseRupees(invalid), null);
});

test("only owned local items can be sold, resolved or cancelled", () => {
  const listing = {
    ...initialState.listings[0],
    id: "own-listing",
    owned: true,
  };
  const created = reducer(initialState, { type: "listing", listing });
  assert.equal(
    reducer(created, { type: "sold", id: listing.id }).listings[0].sold,
    true,
  );
  assert.equal(
    reducer(created, { type: "sold", id: "l1" }).listings[1].sold,
    undefined,
  );
  const trip = {
    ...initialState.trips[0],
    id: "own-trip",
    owned: true,
    members_count: 1,
  };
  const withTrip = reducer(created, { type: "trip", trip });
  const cancelled = reducer(withTrip, { type: "cancelTrip", id: trip.id });
  assert.equal(cancelled.trips[0].cancelled, true);
  assert.equal(
    reducer(cancelled, { type: "toggle", key: "joined_trips", id: trip.id }),
    cancelled,
  );
  const item = { ...initialState.lost_found[0], id: "own-item", owned: true };
  const withItem = reducer(created, { type: "lostItem", item });
  assert.equal(
    reducer(withItem, { type: "resolveLost", id: item.id }).lost_found[0]
      .resolved,
    true,
  );
});
