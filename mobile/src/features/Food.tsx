import { useCampusNow } from "../lib/useCampusNow";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import {
  ChevronDown,
  Check,
  Clock,
  Copy,
  ShoppingBag,
  ThumbsDown,
  ThumbsUp,
  Utensils,
} from "lucide-react-native";
import { useState } from "react";
import { Image, Pressable, View, useWindowDimensions } from "react-native";
import { vendors } from "../data/fixtures";
import messData from "../data/mess.json";
import { useStore } from "../data/store";
import { campusParts, cartTotal, mealNow, meals, money } from "../lib/domain";
import { photos } from "../ui/art";
import {
  Button,
  Card,
  Chips,
  Eyebrow,
  Field,
  IconButton,
  Page,
  Row,
  Section,
  Tag,
  Txt,
} from "../ui/primitives";
import { DestinationNav, WeekStrip } from "../ui/workspace";
import { openDetail } from "../ui/shell";
import { ServiceGlyph } from "../ui/illustrations";
import { useTheme } from "../ui/preferences";
export default function Food() {
  const { colors: c } = useTheme();
  const options = ["Mess menu", "Pre-order", "Gatepass"];
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = options.includes(params.tab ?? "") ? params.tab! : "Mess menu";
  const { state, dispatch } = useStore();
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
      title="Food & hostel"
      subtitle="Mess menus, campus food, and leave drafts."
      action={
        <Button
          label="My orders"
          icon={ShoppingBag}
          variant="secondary"
          small
          onPress={() => openDetail("orders")}
        />
      }
      gap={18}
    >
      <DestinationNav
        items={[
          { label: "Mess menu", glyph: "food" },
          { label: "Pre-order", glyph: "coffee" },
          { label: "Gatepass", glyph: "ride" },
        ]}
        value={tab}
        onChange={(value) => router.setParams({ tab: value })}
      />
      {tab === "Pre-order" && (
        <>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Txt size={21} weight="heading">
                Order ahead
              </Txt>
              <Txt size={13} color={c.muted}>
                Choose a campus outlet and track your pickup.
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
                    <Image
                      source={photos[vendor.image]}
                      accessibilityLabel={vendor.name}
                      style={{
                        width: "100%",
                        height: width >= 700 ? 190 : 136,
                        borderRadius: 20,
                        opacity: vendor.is_open ? 1 : 0.5,
                      }}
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
                  <Row style={{ gap: 4 }}>
                    <Clock size={13} color={c.muted} />
                    <Txt size={12} color={c.muted}>
                      {Math.round(vendor.avg_prep_seconds / 60)} min prep ·{" "}
                      {vendor.queue_length} in queue
                    </Txt>
                  </Row>
                </Pressable>
              ))}
          </View>
          {state.cart.length > 0 && (
            <Button
              label={`View cart · ${money(cartTotal(state.cart))}`}
              icon={ShoppingBag}
              onPress={() => openDetail("cart")}
            />
          )}
          <Tag bg={c.peach} color={c.orange}>
            DEMO CHECKOUT
          </Tag>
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
      {tab === "Gatepass" && <LeaveForm />}
    </Page>
  );
}
export function LeaveForm() {
  const { colors: c } = useTheme();
  const { state, dispatch, toast } = useStore();
  const [destination, setDestination] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("Family visit");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  function generate() {
    const validDate = (s: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s;
    if (
      !destination.trim() ||
      !validDate(from) ||
      !validDate(to) ||
      from > to
    ) {
      setError(
        "Add a destination and valid dates (YYYY-MM-DD). The return date must be on or after departure.",
      );
      return;
    }
    setError("");
    setSaved(false);
    setText(
      `Respected Proctor,\n\nI, ${state.profile.full_name} (${state.profile.reg_no}), residing in ${state.profile.hostel_block}, room ${state.profile.room_no}, request permission to visit ${destination.trim()} from ${from} to ${to} for ${reason.toLowerCase()}. I will return to campus by the stated date and follow the university’s leave procedures.\n\nKindly consider my request.\n\nThank you,\n${state.profile.full_name}`,
    );
  }
  return (
    <>
      <Card style={{ backgroundColor: c.lilac }}>
        <Eyebrow color={c.purple}>HOME IS CALLING</Eyebrow>
        <Txt size={29} weight="heading">
          The words, a little easier.
        </Txt>
        <Txt color={c.purple}>
          Draft a leave request. Submit it through your university’s official
          process.
        </Txt>
      </Card>
      <Card>
        <Field
          label="Where are you headed?"
          value={destination}
          onChangeText={setDestination}
          placeholder="e.g. Home in Bhopal"
        />
        <View style={{ flexDirection: "row", gap: 14 }}>
          <View style={{ flex: 1 }}>
            <Field
              label="Departure (YYYY-MM-DD)"
              value={from}
              onChangeText={setFrom}
              placeholder="2026-10-24"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Return (YYYY-MM-DD)"
              value={to}
              onChangeText={setTo}
              placeholder="2026-10-26"
            />
          </View>
        </View>
        <Txt size={12} weight="bold">
          Reason
        </Txt>
        <Chips
          options={[
            "Family visit",
            "Medical appointment",
            "Personal work",
            "Family function",
          ]}
          value={reason}
          onChange={setReason}
        />
        {!!error && (
          <Txt color={c.red} size={12}>
            {error}
          </Txt>
        )}
        <Button label="Draft my request" onPress={generate} />
      </Card>
      {!!text && (
        <Card>
          <Field
            label="Your leave draft · editable"
            value={text}
            onChangeText={(value) => {
              setText(value);
              setSaved(false);
            }}
            multiline
          />
          <Row style={{ flexWrap: "wrap" }}>
            <Button
              label="Copy request"
              icon={Copy}
              variant="secondary"
              onPress={async () => {
                try {
                  await Clipboard.setStringAsync(text);
                  toast("Copied. Ready to paste into your university portal.");
                } catch {
                  toast(
                    "Copy is unavailable. You can select the draft text instead.",
                  );
                }
              }}
            />
            <Button
              label={saved ? "Draft saved" : "Save draft"}
              disabled={saved || !text.trim()}
              icon={Check}
              onPress={() => {
                dispatch({
                  type: "leave",
                  text,
                  now: new Date().toISOString(),
                });
                setSaved(true);
                toast("Draft saved locally. It has not been submitted.");
              }}
            />
          </Row>
        </Card>
      )}
      {state.leaves.length > 0 && (
        <>
          <Section title="Your saved drafts" />
          {state.leaves.map((leave, i) => (
            <Card key={leave.created_at + i}>
              <Tag bg={c.paper} color={c.muted}>
                DRAFT · NOT SUBMITTED
              </Tag>
              <Txt size={12} color={c.muted}>
                {leave.text}
              </Txt>
            </Card>
          ))}
        </>
      )}
    </>
  );
}
