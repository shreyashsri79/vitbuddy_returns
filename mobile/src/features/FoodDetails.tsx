import { router } from "expo-router";
import { MapPin } from "lucide-react-native";
import { View, useWindowDimensions } from "react-native";
import { menu, vendors } from "../data/fixtures";
import { useStore } from "../data/store";
import { groupFoodCart } from "../lib/foodCart";
import { FoodCartButton, FoodQuantity } from "../ui/food-cart";
import { openDetail } from "../ui/shell";
import { ServiceGlyph } from "../ui/illustrations";
import { cartTotal, money } from "../lib/domain";
import { PhotoPrint } from "../ui/photo-print";
import { Button, Empty, Eyebrow, Row, Tag, Txt } from "../ui/primitives";
import { useTheme } from "../ui/preferences";

export function VendorDetail({ id }: { id: string }) {
  const { colors: c } = useTheme();
  const { width } = useWindowDimensions();
  const vendor = vendors.find((v) => v.id === id);
  if (!vendor)
    return (
      <Empty
        title="We couldn’t find this spot."
        body="Head back to Food to explore the campus menus."
      />
    );
  const items = menu.filter((m) => m.vendor_id === id);
  return (
    <>
      <PhotoPrint
        photo={vendor.image}
        height={width < 600 ? 200 : 250}
        label={vendor.name}
      />
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1, gap: 5 }}>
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
      </Row>
      <Txt color={c.muted}>
        Add favourites from different shops to one cart.
      </Txt>
      <FoodCartButton />
      {items.map((item) => (
        <View
          key={item.id}
          style={{
            borderTopWidth: 1,
            borderColor: c.line,
            paddingVertical: 18,
            gap: 8,
          }}
        >
          <Eyebrow>{item.category}</Eyebrow>
          <Row style={{ alignItems: "flex-start" }}>
            <View style={{ flex: 1, gap: 7 }}>
              <Txt size={20} weight="heading" translate={false}>
                {item.name}
              </Txt>
              <Txt color={c.muted} size={13} translate={false}>
                {item.description}
              </Txt>
            </View>
            <Txt size={18} weight="bold" translate={false}>
              {money(item.price_paise)}
            </Txt>
          </Row>
          <Row style={{ flexWrap: "wrap" }}>
            <Tag
              bg={item.is_veg ? c.sage : c.peach}
              color={item.is_veg ? c.green : c.orange}
            >
              {item.is_veg ? "Vegetarian" : "Non-vegetarian"}
            </Tag>
            {!item.is_available && (
              <Tag bg={c.paper} color={c.muted}>
                SOLD OUT
              </Tag>
            )}
          </Row>
          <FoodQuantity item={item} />
        </View>
      ))}
      {!items.length && (
        <Empty
          title="Menu coming soon."
          body="This spot has not listed its dishes yet."
        />
      )}
    </>
  );
}

// Older saved links remain safe while food ordering is unavailable.
export function OrderingUnavailable() {
  return (
    <Empty
      title="Menus only, for now."
      body="Ordering is unavailable. You can still browse campus menus and prices."
      action={
        <Button
          label="Browse menus"
          onPress={() =>
            router.replace({
              pathname: "/food",
              params: { tab: "Campus menus" },
            })
          }
        />
      }
    />
  );
}

export function CartDetail() {
  const { state, dispatch } = useStore();
  const { colors: c } = useTheme();
  const groups = groupFoodCart(state.cart, vendors);
  if (!groups.length)
    return (
      <Empty
        title="Your food run starts here."
        body="Add favourites from any shop. We’ll group them here for you."
        action={
          <Button
            label="Browse menus"
            onPress={() =>
              router.replace({
                pathname: "/food",
                params: { tab: "Campus menus" },
              })
            }
          />
        }
      />
    );
  return (
    <>
      <Row>
        <View style={{ flex: 1, gap: 8 }}>
          <Eyebrow>ONE CART, EVERY STOP</Eyebrow>
          <Txt size={32} weight="heading">
            Your food run.
          </Txt>
          <Txt color={c.muted}>
            Use this list to order at each shop. Nothing is sent or paid through
            the app.
          </Txt>
        </View>
        <ServiceGlyph kind="food" size={72} />
      </Row>
      {groups.map(({ vendor_id, vendor, items, subtotal_paise }, index) => (
        <View
          key={vendor_id}
          testID={`cart-shop-${vendor_id}`}
          style={{
            borderTopWidth: 2,
            borderColor: c.ink,
            paddingTop: 16,
            gap: 16,
          }}
        >
          <Row style={{ alignItems: "flex-start" }}>
            <Txt size={24} weight="heading" color={c.orange} translate={false}>
              {String(index + 1).padStart(2, "0")}
            </Txt>
            <View style={{ flex: 1, gap: 5 }}>
              <Txt size={22} weight="heading" translate={!vendor}>
                {vendor?.name ?? "Unknown shop"}
              </Txt>
              {!!vendor && (
                <Txt size={12} color={c.muted} translate={false}>
                  {vendor.location}
                </Txt>
              )}
              {vendor && !vendor.is_open && (
                <Tag bg={c.paper} color={c.muted}>
                  CLOSED
                </Tag>
              )}
            </View>
            {!!vendor && (
              <Button
                small
                label="Menu"
                variant="ghost"
                onPress={() => openDetail("vendor", vendor_id)}
              />
            )}
          </Row>
          {items.map((item) => (
            <View
              key={item.id}
              style={{
                borderTopWidth: 1,
                borderColor: c.line,
                paddingTop: 14,
                gap: 10,
              }}
            >
              <Row style={{ alignItems: "flex-start" }}>
                <View style={{ flex: 1, gap: 5 }}>
                  <Txt size={17} weight="bold" translate={false}>
                    {item.name}
                  </Txt>
                  <Txt size={12} color={c.muted}>
                    {money(item.price_paise)} each
                  </Txt>
                </View>
                <Txt weight="bold" translate={false}>
                  {money(item.price_paise * item.quantity)}
                </Txt>
              </Row>
              <FoodQuantity item={item} />
            </View>
          ))}
          <Row
            style={{
              justifyContent: "space-between",
              paddingVertical: 12,
              borderTopWidth: 1,
              borderStyle: "dashed",
              borderColor: c.line,
            }}
          >
            <Txt weight="bold">Shop subtotal</Txt>
            <Txt size={20} weight="heading" translate={false}>
              {money(subtotal_paise)}
            </Txt>
          </Row>
        </View>
      ))}
      <Row
        style={{
          justifyContent: "space-between",
          paddingVertical: 18,
          borderTopWidth: 2,
          borderColor: c.ink,
        }}
      >
        <Txt size={20} weight="heading">
          Estimated total
        </Txt>
        <Txt size={26} weight="heading" translate={false}>
          {money(cartTotal(state.cart))}
        </Txt>
      </Row>
      <Txt color={c.muted} size={12}>
        Confirm prices and availability at the shops.
      </Txt>
      <Button
        label="Browse menus"
        variant="secondary"
        onPress={() =>
          router.push({ pathname: "/food", params: { tab: "Campus menus" } })
        }
      />
      <Button
        label="Clear cart"
        variant="ghost"
        onPress={() => dispatch({ type: "clearCart" })}
      />
    </>
  );
}
