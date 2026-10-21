import { strict as assert } from "node:assert";
import { test } from "node:test";
import { initialState, reducer } from "../data/demoReducer";
import { menu } from "../data/fixtures";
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
test("cart rejects unavailable/cross-vendor lines and duplicate checkout cannot create another order", () => {
  const cart = reducer(initialState, { type: "cart", item: menu[0], delta: 2 });
  assert.equal(reducer(cart, { type: "cart", item: menu[5], delta: 1 }), cart);
  assert.equal(reducer(cart, { type: "cart", item: menu[4], delta: 1 }), cart);
  const action = {
    type: "checkout" as const,
    id: "test-order",
    now: "2026-10-21T10:00:00Z",
  };
  const placed = reducer(cart, action);
  assert.equal(placed.orders.length, 1);
  assert.equal(placed.orders[0].total_paise, 8000);
  assert.equal(placed.cart.length, 0);
  assert.equal(placed.orders[0].items[0].name_snapshot, "Classic Maggi");
  assert.equal(reducer(placed, action), placed);
  const preparing = reducer(placed, {
    type: "tick",
    now: Date.parse(action.now) + 17000,
  });
  assert.equal(preparing.orders[0].status, "preparing");
  assert.equal(
    reducer(preparing, { type: "cancelOrder", id: action.id }).orders[0].status,
    "preparing",
  );
  const cancelled = reducer(placed, { type: "cancelOrder", id: action.id });
  assert.equal(
    reducer(cancelled, { type: "tick", now: Date.parse(action.now) + 40000 })
      .orders[0].status,
    "cancelled",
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
