import { router } from "expo-router";
import {
  Check,
  CheckCircle,
  ChefHat,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
} from "lucide-react-native";
import { useState } from "react";
import { Image, View, useWindowDimensions } from "react-native";
import { menu, vendors } from "../data/fixtures";
import { localId, useStore } from "../data/store";
import { cartTotal, money } from "../lib/domain";
import { photos } from "../ui/art";
import {
  Button,
  Card,
  Empty,
  Eyebrow,
  IconButton,
  Row,
  Tag,
  Txt,
} from "../ui/primitives";
import { openDetail } from "../ui/shell";
import { useLanguage, useTheme } from "../ui/preferences";
export function VendorDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { width } = useWindowDimensions();
  const vendor = vendors.find((v) => v.id === id);
  const { state, dispatch, toast } = useStore();
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  if (!vendor)
    return (
      <Empty
        title="We couldn’t find this spot."
        body="Head back to Food & hostel to explore the campus menu."
      />
    );
  const items = menu.filter((m) => m.vendor_id === id);
  return (
    <>
      <Image
        source={photos[vendor.image]}
        style={{
          width: "100%",
          height: width < 600 ? 200 : 250,
          borderRadius: 20,
        }}
        accessibilityLabel={vendor.name}
      />
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}>
          <Txt size={width < 600 ? 26 : 34} weight="heading" translate={false}>
            {vendor.name}
          </Txt>
          <Txt color={c.muted} translate={false}>
            {vendor.tagline}
          </Txt>
        </View>
        <Tag bg={vendor.is_open ? c.sage : c.paper}>
          {vendor.is_open ? "OPEN NOW" : "CLOSED"}
        </Tag>
      </Row>
      <Row>
        <MapPin size={15} color={c.muted} />
        <Txt color={c.muted} size={12} translate={false}>
          {vendor.location}
        </Txt>
        <Clock size={15} color={c.muted} />
        <Txt color={c.muted} size={12}>
          {vendor.avg_prep_seconds / 60} min prep
        </Txt>
      </Row>
      {!vendor.is_open && (
        <Empty
          title="Taking a little break."
          body="This demo outlet is closed. Explore another spot for your next bite."
          action={
            <Button
              label="Explore open spots"
              onPress={() => router.replace("/food")}
            />
          }
        />
      )}
      {vendor.is_open &&
        items.map((item) => {
          const quantity =
            state.cart.find((l) => l.id === item.id)?.quantity ?? 0;
          return (
            <Card key={item.id}>
              <Row>
                <View style={{ flex: 1, gap: 6 }}>
                  <Eyebrow>{item.category}</Eyebrow>
                  <Row>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 3,
                        backgroundColor: item.is_veg ? c.green : c.orange,
                      }}
                    />
                    <Txt size={20} weight="heading" translate={false}>
                      {item.name}
                    </Txt>
                  </Row>
                  <Txt color={c.muted} size={12} translate={false}>
                    {item.description}
                  </Txt>
                  <Txt size={17} weight="bold">
                    {money(item.price_paise)}
                  </Txt>
                </View>
                {!item.is_available ? (
                  <Tag bg={c.paper} color={c.muted}>
                    SOLD OUT
                  </Tag>
                ) : quantity > 0 ? (
                  <Row
                    style={{
                      gap: 0,
                      borderWidth: 1,
                      borderColor: c.line,
                      borderRadius: 10,
                    }}
                  >
                    <IconButton
                      icon={Minus}
                      label={`Remove one ${item.name}`}
                      onPress={() =>
                        dispatch({ type: "cart", item, delta: -1 })
                      }
                    />
                    <Txt weight="bold">{quantity}</Txt>
                    <IconButton
                      icon={Plus}
                      label={`Add one ${item.name}`}
                      onPress={() => dispatch({ type: "cart", item, delta: 1 })}
                    />
                  </Row>
                ) : (
                  <Button
                    label="Add"
                    small
                    icon={Plus}
                    variant="secondary"
                    onPress={() => {
                      if (
                        state.cart.length &&
                        state.cart[0].vendor_id !== item.vendor_id
                      ) {
                        setConfirmSwitch(true);
                        return;
                      }
                      dispatch({ type: "cart", item, delta: 1 });
                      toast(`${item.name} added to your cart.`);
                    }}
                  />
                )}
              </Row>
            </Card>
          );
        })}
      {confirmSwitch && (
        <Card style={{ backgroundColor: c.yellow }}>
          <Txt weight="bold">One kitchen at a time.</Txt>
          <Txt size={13}>
            Your cart has items from another spot. Clear that cart to start an
            order here?
          </Txt>
          <Row>
            <Button
              label="Keep my cart"
              variant="secondary"
              onPress={() => setConfirmSwitch(false)}
            />
            <Button
              label="Clear cart"
              onPress={() => {
                dispatch({ type: "clearCart" });
                setConfirmSwitch(false);
              }}
            />
          </Row>
        </Card>
      )}
      {state.cart.length > 0 && (
        <Button
          label={`View cart · ${state.cart.reduce((s, x) => s + x.quantity, 0)} items · ${money(cartTotal(state.cart))}`}
          icon={ShoppingBag}
          onPress={() => openDetail("cart")}
        />
      )}
    </>
  );
}
export function CartDetail() {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const [processing, setProcessing] = useState(false);
  if (!state.cart.length)
    return (
      <Empty
        title="A little room for something good."
        body="Your cart is empty. Find your next campus favourite."
        action={
          <Button
            label="Explore food"
            onPress={() => router.replace("/food")}
          />
        }
      />
    );
  const vendor = vendors.find((v) => v.id === state.cart[0].vendor_id)!;
  return (
    <>
      <Eyebrow>A BREAK WORTH TAKING</Eyebrow>
      <Txt size={34} weight="heading">
        Your little pick-me-up.
      </Txt>
      <Txt color={c.muted}>
        {vendor.name} · Pickup at {vendor.location}
      </Txt>
      {state.cart.map((line) => (
        <Card key={line.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Txt size={18} weight="heading" translate={false}>
                {line.name}
              </Txt>
              <Txt color={c.muted}>{money(line.price_paise)} each</Txt>
            </View>
            <Row style={{ gap: 0 }}>
              <IconButton
                icon={Minus}
                label={`Remove one ${line.name}`}
                onPress={() =>
                  dispatch({ type: "cart", item: line, delta: -1 })
                }
              />
              <Txt weight="bold">{line.quantity}</Txt>
              <IconButton
                icon={Plus}
                label={`Add one ${line.name}`}
                onPress={() => dispatch({ type: "cart", item: line, delta: 1 })}
              />
            </Row>
            <Txt weight="bold">{money(line.price_paise * line.quantity)}</Txt>
          </Row>
        </Card>
      ))}
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt color={c.muted}>Item total</Txt>
          <Txt>{money(cartTotal(state.cart))}</Txt>
        </Row>
        <Row style={{ justifyContent: "space-between" }}>
          <Txt color={c.muted}>Platform fee</Txt>
          <Tag>FREE</Tag>
        </Row>
        <View style={{ height: 1, backgroundColor: c.line }} />
        <Row style={{ justifyContent: "space-between" }}>
          <Txt size={22} weight="heading">
            Total
          </Txt>
          <Txt size={25} weight="heading">
            {money(cartTotal(state.cart))}
          </Txt>
        </Row>
      </Card>
      <Card style={{ backgroundColor: c.yellow }}>
        <Txt weight="bold">A practice order, on the house.</Txt>
        <Txt size={13} color={c.muted}>
          This is a local demo. No payment is collected and no order is sent to
          a vendor. The demo kitchen will get your order ready in about 30
          seconds.
        </Txt>
      </Card>
      <Button
        label={
          processing
            ? "Placing demo order…"
            : `Place demo order · ${money(cartTotal(state.cart))}`
        }
        icon={ShoppingBag}
        disabled={processing}
        onPress={() => {
          setProcessing(true);
          const id = localId();
          dispatch({ type: "checkout", id, now: new Date().toISOString() });
          router.replace({
            pathname: "/detail",
            params: { kind: "order", id },
          });
        }}
      />
    </>
  );
}
export function OrderDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { state, dispatch, toast } = useStore();
  const order = state.orders.find((o) => o.id === id);
  if (!order)
    return (
      <Empty
        title="Order not found."
        body="This order may belong to a different demo session."
      />
    );
  const steps = ["placed", "accepted", "preparing", "ready", "completed"];
  const index = steps.indexOf(order.status);
  const title =
    order.status === "ready"
      ? "Your break is ready."
      : order.status === "completed"
        ? "Hope that hit the spot."
        : order.status === "cancelled"
          ? "Maybe another time."
          : "Good things are cooking.";
  return (
    <>
      <Card
        style={{ backgroundColor: c.sage, alignItems: "center", padding: 32 }}
      >
        <View
          style={{ padding: 18, borderRadius: 50, backgroundColor: c.surface }}
        >
          <ChefHat size={44} color={c.green} strokeWidth={1.4} />
        </View>
        <Tag>DEMO ORDER · NO PAYMENT</Tag>
        <Txt size={32} weight="heading" style={{ textAlign: "center" }}>
          {title}
        </Txt>
        <Txt color={c.green}>
          {order.vendor_name} · {order.short_code}
        </Txt>
        <Txt color={c.green} size={13}>
          {order.status === "ready"
            ? "Ready for simulated pickup."
            : order.status === "cancelled"
              ? "Cancelled locally. No refund is needed."
              : order.status === "completed"
                ? "Demo pickup complete."
                : "The demo kitchen moves through each stage automatically."}
        </Txt>
      </Card>
      {order.status !== "cancelled" && (
        <Card>
          {steps.map((step, i) => (
            <Row key={step} style={{ paddingVertical: 10 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  justifyContent: "center",
                  alignItems: "center",
                  backgroundColor: i <= index ? c.green : c.line,
                }}
              >
                {i <= index ? (
                  <Check size={17} color={c.white} />
                ) : (
                  <Txt size={12} color={c.muted}>
                    {i + 1}
                  </Txt>
                )}
              </View>
              <Txt
                weight={i === index ? "bold" : "body"}
                color={i <= index ? c.ink : c.muted}
                style={{ textTransform: "capitalize", flex: 1 }}
              >
                {step === "completed" ? "Picked up" : step}
              </Txt>
              {i === index && <Tag>CURRENT</Tag>}
            </Row>
          ))}
        </Card>
      )}
      <Card>
        <Eyebrow>YOUR ORDER · PRICE SNAPSHOTS</Eyebrow>
        {order.items.map((item, i) => (
          <Row key={i} style={{ justifyContent: "space-between" }}>
            <Txt>
              {item.quantity} × {item.name_snapshot}
            </Txt>
            <Txt>{money(item.price_paise * item.quantity)}</Txt>
          </Row>
        ))}
        <View style={{ height: 1, backgroundColor: c.line }} />
        <Row style={{ justifyContent: "space-between" }}>
          <Txt weight="bold">Total</Txt>
          <Txt weight="bold">{money(order.total_paise)}</Txt>
        </Row>
      </Card>
      {["placed", "accepted"].includes(order.status) && (
        <Button
          label="Cancel demo order"
          variant="secondary"
          onPress={() => {
            dispatch({ type: "cancelOrder", id });
            toast(
              "Cancellation requested. Only placed or accepted orders can be cancelled.",
            );
          }}
        />
      )}
      {order.status === "ready" && (
        <Button
          label="Simulate pickup"
          icon={CheckCircle}
          onPress={() => dispatch({ type: "completeOrder", id })}
        />
      )}
      <Button
        label="Back to campus"
        variant="secondary"
        onPress={() => router.replace("/")}
      />
    </>
  );
}
export function Orders() {
  const { colors: c } = useTheme();
  const { locale, t } = useLanguage();
  const { state } = useStore();
  return (
    <>
      <Txt size={32} weight="heading">
        Your campus cravings.
      </Txt>
      {state.orders.length ? (
        state.orders.map((o) => (
          <Card key={o.id} onPress={() => openDetail("order", o.id)}>
            <Row style={{ justifyContent: "space-between" }}>
              <View>
                <Txt size={20} weight="heading">
                  {o.vendor_name}
                </Txt>
                <Txt color={c.muted} size={12}>
                  {o.short_code} ·{" "}
                  {new Date(o.created_at).toLocaleDateString(locale, {
                    timeZone: "Asia/Kolkata",
                  })}
                </Txt>
              </View>
              <Tag>{t(o.status).toLocaleUpperCase(locale)}</Tag>
            </Row>
            <Txt color={c.muted} size={12} translate={false}>
              {o.items
                .map((i) => `${i.quantity} × ${i.name_snapshot}`)
                .join(", ")}
            </Txt>
            <Txt weight="bold">{money(o.total_paise)}</Txt>
          </Card>
        ))
      ) : (
        <Empty
          title="Your next favourite is out there."
          body="No orders yet. Find something you’re craving."
          action={
            <Button label="Find food" onPress={() => router.replace("/food")} />
          }
        />
      )}
    </>
  );
}
