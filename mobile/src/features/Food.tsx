import { MotionPressable as Pressable } from "../ui/motion";
import { useCampusNow } from "../lib/useCampusNow";
import { router, useLocalSearchParams } from "expo-router";
import {
  ChevronDown,
  ThumbsDown,
  ThumbsUp,
  Utensils,
} from "lucide-react-native";
import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { vendors } from "../data/fixtures";
import messData from "../data/mess.json";
import { useStore } from "../data/store";
import { campusParts, mealNow, meals } from "../lib/domain";
import { FoodCartButton } from "../ui/food-cart";
import { PhotoPrint } from "../ui/photo-print";
import { Card, Chips, IconButton, Page, Row, Tag, Txt } from "../ui/primitives";
import { DestinationNav, WeekStrip } from "../ui/workspace";
import { openDetail } from "../ui/shell";
import { ServiceGlyph } from "../ui/illustrations";
import { useTheme } from "../ui/preferences";
export default function Food() {
  const { colors: c } = useTheme();
  const { state, dispatch } = useStore();
  const isHosteler = state.profile.residence_type !== "day_scholar";
  const options = isHosteler ? ["Mess menu", "Campus menus"] : ["Campus menus"];
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = options.includes(params.tab ?? "") ? params.tab! : options[0];
  const { width } = useWindowDimensions();
  const now = useCampusNow();
  const current = mealNow(now);
  const [day, setDay] = useState(campusParts(now).day);
  const [vendorFilter, setVendorFilter] = useState("All spots");
  const [chooseCaterer, setChooseCaterer] = useState(false);
  const menus = messData.messMenus as Record<
    string,
    { days: Record<string, Record<string, string>> }
  >;
  const caterers = Object.keys(menus);
  const catererLabel = (key: string) =>
    key
      .split("_")
      .map((x) => x[0].toUpperCase() + x.slice(1))
      .join(" ");
  return (
    <Page
      title="Food"
      subtitle="Explore campus menus and find your next favourite."
      action={<FoodCartButton compact />}
      gap={18}
    >
      {isHosteler && (
        <DestinationNav
          items={[
            { label: "Mess menu", glyph: "food" },
            { label: "Campus menus", glyph: "coffee" },
          ]}
          value={tab}
          onChange={(value) => router.setParams({ tab: value })}
        />
      )}
      {tab === "Campus menus" && (
        <>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Txt size={21} weight="heading">
                Campus menus
              </Txt>
              <Txt size={13} color={c.muted}>
                Add favourites from different shops to one cart.
              </Txt>
            </View>
            <ServiceGlyph kind="coffee" size={58} />
          </Row>
          <Chips
            options={["All spots", "Open now", "Quick bites", "Coffee"]}
            value={vendorFilter}
            onChange={setVendorFilter}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
            {vendors
              .filter(
                (v) =>
                  vendorFilter === "All spots" ||
                  (vendorFilter === "Open now" && v.is_open) ||
                  (vendorFilter === "Coffee" && v.image === "coffee") ||
                  (vendorFilter === "Quick bites" &&
                    v.avg_prep_seconds <= 600 &&
                    v.image !== "coffee"),
              )
              .map((vendor) => (
                <Pressable
                  key={vendor.id}
                  accessibilityRole="button"
                  onPress={() => openDetail("vendor", vendor.id)}
                  style={({ pressed }) => ({
                    width:
                      width >= 1100 ? "31.5%" : width >= 360 ? "47.5%" : "100%",
                    flexGrow: 1,
                    gap: 8,
                    opacity: pressed ? 0.7 : 1,
                    marginBottom: 10,
                  })}
                >
                  <View>
                    <PhotoPrint
                      photo={vendor.image}
                      label={vendor.name}
                      height={width >= 700 ? 190 : 136}
                      muted={!vendor.is_open}
                    />
                    <View style={{ position: "absolute", left: 10, top: 10 }}>
                      <Tag
                        bg={c.surface}
                        color={vendor.is_open ? c.green : c.muted}
                      >
                        {vendor.is_open ? "OPEN NOW" : "CLOSED"}
                      </Tag>
                    </View>
                  </View>
                  <Txt size={16} weight="bold" translate={false}>
                    {vendor.name}
                  </Txt>
                  <Txt size={12} color={c.muted} translate={false}>
                    {vendor.location}
                  </Txt>
                </Pressable>
              ))}
          </View>
        </>
      )}
      {tab === "Mess menu" && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: chooseCaterer }}
            onPress={() => setChooseCaterer(!chooseCaterer)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: 48,
              gap: 10,
            }}
          >
            <View
              style={{ padding: 9, borderRadius: 12, backgroundColor: c.peach }}
            >
              <Utensils size={19} color={c.orange} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt size={15} weight="bold" translate={false}>
                {catererLabel(state.profile.mess_caterer)}
              </Txt>
              <Txt size={12} color={c.muted}>
                Mess menu
              </Txt>
            </View>
            <ChevronDown size={18} color={c.muted} />
          </Pressable>
          {chooseCaterer && (
            <Chips
              options={caterers.map(catererLabel)}
              value={catererLabel(state.profile.mess_caterer)}
              onChange={(label) => {
                const key = caterers.find((k) => catererLabel(k) === label)!;
                dispatch({
                  type: "profile",
                  profile: { ...state.profile, mess_caterer: key },
                });
                setChooseCaterer(false);
              }}
            />
          )}
          <WeekStrip value={day} onChange={setDay} now={now} />
          <Row style={{ justifyContent: "space-between", gap: 8 }}>
            <Txt size={20} weight="heading">
              {day}
            </Txt>
            {day === current.day && (
              <Tag bg={c.sage} color={c.green}>
                {current.live
                  ? "ON THE TABLE NOW"
                  : current.tomorrow
                    ? "TOMORROW’S FIRST PLATE"
                    : "YOUR NEXT PLATE"}
              </Tag>
            )}
          </Row>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
            {meals.map((meal, index) => {
              const text =
                menus[state.profile.mess_caterer]?.days[day]?.[meal.key];
              const key = `mess:${state.profile.mess_caterer}:${day}:${meal.key}`;
              const highlighted =
                current.key === meal.key && current.day === day;
              return (
                <Card
                  key={meal.key}
                  style={{
                    width: width >= 1100 ? "48%" : "100%",
                    flexGrow: 1,
                    paddingVertical: 18,
                    backgroundColor: "transparent",
                    borderColor: `${c.ink}20`,
                    gap: 12,
                  }}
                >
                  <Row>
                    <ServiceGlyph
                      kind={index === 0 || index === 2 ? "coffee" : "food"}
                      size={58}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt size={18} weight="bold">
                        {meal.label}
                      </Txt>
                      <Txt size={12} color={c.muted}>
                        {meal.time}
                      </Txt>
                    </View>
                    {highlighted && current.live && <Tag>SERVING NOW</Tag>}
                  </Row>
                  <Txt
                    size={15}
                    style={{ lineHeight: 23, textTransform: "capitalize" }}
                    translate={!text}
                  >
                    {text
                      ? text
                          .split(",")
                          .map((x) => x.trim().toLowerCase())
                          .join(" · ")
                      : "No menu has been listed for this meal."}
                  </Txt>
                  <Row
                    style={{
                      borderTopWidth: 1,
                      borderColor: highlighted ? `${c.orange}22` : c.line,
                      paddingTop: 4,
                    }}
                  >
                    <Txt size={12} color={c.muted} style={{ flex: 1 }}>
                      How was your plate?
                    </Txt>
                    <IconButton
                      icon={ThumbsUp}
                      label={`Like ${meal.label}`}
                      active={state.votes[key] === 1}
                      onPress={() =>
                        dispatch({ type: "vote", id: key, value: 1 })
                      }
                    />
                    <IconButton
                      icon={ThumbsDown}
                      label={`Dislike ${meal.label}`}
                      active={state.votes[key] === -1}
                      onPress={() =>
                        dispatch({ type: "vote", id: key, value: -1 })
                      }
                    />
                  </Row>
                </Card>
              );
            })}
          </View>
          <Txt color={c.muted} size={12}>
            Historical menu from your original VITBuddy repository. Confirm
            current meals with your caterer.
          </Txt>
        </>
      )}
    </Page>
  );
}
