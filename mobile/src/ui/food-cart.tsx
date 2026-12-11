import { Minus, Plus, ShoppingBag } from "lucide-react-native";
import { View } from "react-native";
import { useStore } from "../data/store";
import type { MenuItem } from "../data/types";
import { cartTotal, money } from "../lib/domain";
import { Button, IconButton, Row, Txt } from "./primitives";
import { openDetail } from "./shell";
import { useTheme } from "./preferences";

export function FoodCartButton({ compact = false }: { compact?: boolean }) {
  const { state } = useStore();
  const count = state.cart.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <Button
      label={
        compact
          ? `Cart · ${count}`
          : `View cart · ${count} items · ${money(cartTotal(state.cart))}`
      }
      icon={ShoppingBag}
      small={compact}
      variant={compact ? "secondary" : "primary"}
      onPress={() => openDetail("cart")}
    />
  );
}

export function FoodQuantity({ item }: { item: MenuItem }) {
  const { state, dispatch } = useStore();
  const { colors: c } = useTheme();
  const quantity =
    state.cart.find(
      (line) => line.id === item.id && line.vendor_id === item.vendor_id,
    )?.quantity ?? 0;
  if (!quantity)
    return (
      <Button
        label={`Add ${item.name}`}
        icon={Plus}
        small
        variant="secondary"
        disabled={!item.is_available}
        onPress={() => dispatch({ type: "cart", item, delta: 1 })}
      />
    );
  return (
    <Row
      style={{
        gap: 0,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 14,
        alignSelf: "flex-start",
      }}
    >
      <IconButton
        icon={Minus}
        label={`Remove one ${item.name}`}
        onPress={() => dispatch({ type: "cart", item, delta: -1 })}
      />
      <Txt
        weight="bold"
        translate={false}
        style={{ minWidth: 24, textAlign: "center" }}
      >
        {quantity}
      </Txt>
      {quantity < 20 && item.is_available ? (
        <IconButton
          icon={Plus}
          label={`Add one ${item.name}`}
          onPress={() => dispatch({ type: "cart", item, delta: 1 })}
        />
      ) : (
        <View style={{ width: 44, alignItems: "center" }}>
          <Txt size={11} color={c.muted}>
            {quantity >= 20 ? "MAX" : "SOLD OUT"}
          </Txt>
        </View>
      )}
    </Row>
  );
}
