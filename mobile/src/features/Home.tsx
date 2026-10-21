import { router } from "expo-router";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  Compass,
  GraduationCap,
  MapPin,
  ShoppingBag,
  Utensils,
} from "lucide-react-native";
import { useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { ServiceGlyph, Glyph } from "../ui/illustrations";
import { EventCover } from "../ui/event-cover";
import { photos } from "../ui/art";
import { events, timetable, vendors } from "../data/fixtures";
import messData from "../data/mess.json";
import { useStore } from "../data/store";
import { attendance, campusParts, mealNow, meals } from "../lib/domain";
import { useCampusNow } from "../lib/useCampusNow";
import { Card, Row, Txt, Section, Tag } from "../ui/primitives";
import { openDetail } from "../ui/shell";
import { useLanguage, useTheme } from "../ui/preferences";
const go = (pathname: "/study" | "/food" | "/campus", tab: string) =>
  router.navigate({ pathname, params: { tab } });
export default function Home() {
  const { colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const { state } = useStore();
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const now = useCampusNow();
  const { day, minutes } = campusParts(now);
  const currentMeal = mealNow(now);
  const [chosenMeal, setChosenMeal] = useState<string | null>(null);
  const selected = meals.find(
    (m) => m.key === (chosenMeal ?? currentMeal.key),
  )!;
  const menuDay = chosenMeal ? day : currentMeal.day;
  const menus = messData.messMenus as Record<
    string,
    { days: Record<string, Record<string, string>> }
  >;
  const dishes =
    menus[state.profile.mess_caterer]?.days[menuDay]?.[selected.key];
  const today = timetable[day] ?? [];
  const upcoming = today.filter((slot) => {
    const [h, m] = slot.end.split(":").map(Number);
    return h * 60 + m > minutes;
  });
  const next = upcoming[0];
  const course = next ? state.courses[next.course] : null;
  const risk = state.courses.filter(
    (course) => attendance(course.attended, course.total).percentage < 75,
  );
  const active = state.orders.find(
    (order) => !["completed", "cancelled", "refunded"].includes(order.status),
  );
  const greeting =
    minutes < 720 ? "Morning" : minutes < 1020 ? "Afternoon" : "Evening";
  const firstName = state.profile.full_name.split(" ")[0];
  const shortcuts: { label: string; glyph: Glyph; onPress: () => void }[] = [
    {
      label: "Study resources",
      glyph: "books",
      onPress: () => go("/study", "Resources"),
    },
    {
      label: "Pre-order",
      glyph: "coffee",
      onPress: () => go("/food", "Pre-order"),
    },
    {
      label: "Marketplace",
      glyph: "shop",
      onPress: () => go("/campus", "Marketplace"),
    },
    {
      label: "Cab share",
      glyph: "ride",
      onPress: () => go("/campus", "Cab share"),
    },
  ];
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: "transparent" }}
      contentContainerStyle={{
        padding: wide ? 32 : 20,
        paddingTop: 8,
        paddingBottom: wide ? 40 : 150,
      }}
    >
      <View
        style={{ maxWidth: 1160, width: "100%", alignSelf: "center", gap: 22 }}
      >
        <View style={{ gap: 3 }}>
          <Txt
            size={wide ? 32 : 26}
            weight="heading"
            style={{ letterSpacing: -0.8 }}
            translate={false}
          >
            {t(greeting)}, {firstName}.
          </Txt>
          <Txt size={13} color={c.muted} translate={false}>
            {new Intl.DateTimeFormat(locale, {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "Asia/Kolkata",
            }).format(now)}
          </Txt>
        </View>
        {active && (
          <Card
            onPress={() => openDetail("order", active.id)}
            style={{ padding: 14, backgroundColor: c.sage, borderWidth: 0 }}
          >
            <Row>
              <ShoppingBag size={22} color={c.green} />
              <View style={{ flex: 1 }}>
                <Txt size={15} weight="bold" color={c.green}>
                  {active.status === "ready"
                    ? "Your food is ready!"
                    : "Something good is cooking."}
                </Txt>
                <Txt size={12} color={c.green} translate={false}>
                  {active.vendor_name} · {active.short_code}
                </Txt>
              </View>
              <ChevronRight size={18} color={c.green} />
            </Row>
          </Card>
        )}
        <View style={{ flexDirection: wide ? "row" : "column", gap: 20 }}>
          <View style={{ flex: wide ? 1.15 : undefined, gap: 12 }}>
            <View>
              <Section
                title="Your classes"
                action="Timetable"
                onPress={() => go("/study", "Timetable")}
              />
              <Card
                label="Open timetable"
                onPress={() => go("/study", "Timetable")}
                style={{
                  backgroundColor: "transparent",
                  borderWidth: 0,
                  borderBottomWidth: 0,
                  padding: 0,
                  paddingVertical: 10,
                  gap: 16,
                }}
              >
                <Row style={{ justifyContent: "space-between" }}>
                  <Row style={{ gap: 6 }}>
                    <CalendarDays size={15} color={c.purple} />
                    <Txt
                      size={13}
                      weight="bold"
                      color={c.purple}
                      translate={false}
                    >
                      {next ? `${next.time} – ${next.end}` : t(day)}
                    </Txt>
                  </Row>
                  {course && (
                    <Tag bg={c.surface} color={c.purple}>
                      {course.course_code}
                    </Tag>
                  )}
                </Row>
                <Row style={{ alignItems: "center", gap: 12 }}>
                  <View style={{ flex: 1, gap: 8 }}>
                    <Txt
                      size={27}
                      weight="heading"
                      color={c.ink}
                      translate={false}
                      style={{ lineHeight: 33, letterSpacing: -0.6 }}
                    >
                      {course
                        ? course.course_title
                        : t(
                            today.length
                              ? "You’re done for today."
                              : "No classes today.",
                          )}
                    </Txt>
                    {course ? (
                      <Row style={{ gap: 4 }}>
                        <MapPin size={14} color={c.purple} />
                        <Txt size={13} color={c.purple} translate={false}>
                          {course.room} · {course.slot_code}
                        </Txt>
                      </Row>
                    ) : (
                      <Txt size={13} color={c.purple}>
                        Your next class will appear here.
                      </Txt>
                    )}
                  </View>
                  <ServiceGlyph kind="books" size={76} />
                </Row>
                {!!upcoming[1] && (
                  <Row
                    style={{
                      paddingTop: 9,
                      borderTopWidth: 1,
                      borderColor: `${c.purple}22`,
                      justifyContent: "space-between",
                    }}
                  >
                    <Txt size={12} color={c.purple} translate={false}>
                      {t("Then")} {upcoming[1].time} ·{" "}
                      {state.courses[upcoming[1].course].course_code}
                    </Txt>
                    <ArrowUpRight size={15} color={c.purple} />
                  </Row>
                )}
              </Card>
            </View>
            <Row
              style={{
                alignItems: "stretch",
                gap: 0,
                paddingVertical: 16,
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: `${c.ink}20`,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Attendance dashboard")}
                onPress={() => go("/study", "Attendance")}
                style={{
                  flex: 1.2,
                  paddingEnd: 16,
                  gap: 4,
                }}
              >
                <Row style={{ justifyContent: "space-between", gap: 6 }}>
                  <Txt
                    size={12}
                    weight="medium"
                    color={risk.length ? c.warningInk : c.green}
                  >
                    Attendance
                  </Txt>
                  <Txt
                    size={21}
                    weight="bold"
                    color={risk.length ? c.warningInk : c.green}
                    translate={false}
                  >
                    {risk.length
                      ? Math.round(
                          attendance(risk[0].attended, risk[0].total)
                            .percentage,
                        ) + "%"
                      : "✓"}
                  </Txt>
                </Row>
                <Txt size={11} color={risk.length ? c.warningInk : c.green}>
                  {risk.length
                    ? `${risk[0].course_code} · Below 75%`
                    : "All courses on track"}
                </Txt>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Grade targets")}
                onPress={() => go("/study", "Grades")}
                style={{
                  flex: 1,
                  borderStartWidth: 1,
                  borderColor: `${c.ink}20`,
                  paddingStart: 16,
                  gap: 4,
                }}
              >
                <Row style={{ justifyContent: "space-between", gap: 6 }}>
                  <Txt size={12} weight="medium">
                    Grade targets
                  </Txt>
                  <ArrowUpRight size={15} color={c.muted} />
                </Row>
                <Txt size={12} color={c.muted}>
                  {state.courses.length} courses
                </Txt>
              </Pressable>
            </Row>
          </View>
          <View style={{ flex: wide ? 1 : undefined }}>
            <Section
              title={menuDay === day ? "Today’s mess" : "Tomorrow’s mess"}
              action="Full menu"
              onPress={() => go("/food", "Mess menu")}
            />
            <View style={{ gap: 0 }}>
              <Row
                style={{
                  gap: 0,
                  borderBottomWidth: 1,
                  borderColor: `${c.ink}20`,
                }}
              >
                {meals.map((meal) => (
                  <Pressable
                    key={meal.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: selected.key === meal.key }}
                    aria-selected={selected.key === meal.key}
                    onPress={() => setChosenMeal(meal.key)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      justifyContent: "center",
                      alignItems: "center",
                      borderBottomWidth: 2,
                      borderColor:
                        selected.key === meal.key ? c.action : "transparent",
                    }}
                  >
                    <Txt
                      size={12}
                      weight={selected.key === meal.key ? "bold" : "body"}
                      color={selected.key === meal.key ? c.orange : c.muted}
                    >
                      {meal.label}
                    </Txt>
                  </Pressable>
                ))}
              </Row>
              <Row style={{ paddingVertical: 18, gap: 12 }}>
                <ServiceGlyph kind="food" size={72} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Txt
                    size={13}
                    weight="bold"
                    color={c.orange}
                    translate={false}
                  >
                    {selected.time}
                  </Txt>
                  <Txt
                    size={14}
                    numberOfLines={2}
                    style={{ textTransform: "capitalize", lineHeight: 21 }}
                    translate={false}
                  >
                    {dishes
                      ? dishes
                          .split(/[,·]/)
                          .slice(0, 4)
                          .map((x) => x.trim().toLowerCase())
                          .join(" · ")
                      : t("Menu unavailable. Check again later.")}
                  </Txt>
                </View>
              </Row>
              {wide && (
                <Row
                  style={{
                    padding: 16,
                    borderTopWidth: 1,
                    borderColor: c.line,
                    justifyContent: "space-between",
                  }}
                >
                  <Txt size={12} color={c.muted} translate={false}>
                    {state.profile.mess_caterer.replace(/_/g, " ")}
                  </Txt>
                  <Utensils size={15} color={c.muted} />
                </Row>
              )}
            </View>
          </View>
        </View>
        <Row style={{ alignItems: "stretch", gap: 8 }}>
          {shortcuts.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              onPress={item.onPress}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 92,
                alignItems: "center",
                gap: 7,
                paddingVertical: 5,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <ServiceGlyph kind={item.glyph} size={52} />
              <Txt size={12} weight="medium" style={{ textAlign: "center" }}>
                {item.label}
              </Txt>
            </Pressable>
          ))}
        </Row>
        <View>
          <Section
            title="Upcoming events"
            action="See all"
            onPress={() => go("/campus", "Events")}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 14, paddingBottom: 3 }}
          >
            {events.map((event, i) => (
              <Pressable
                key={event.id}
                accessibilityRole="button"
                accessibilityLabel={event.title.replace("\n", " ")}
                onPress={() => openDetail("event", event.id)}
                style={{
                  width: wide ? 340 : Math.min(width - 74, 310),
                  gap: 9,
                }}
              >
                <View style={{ borderRadius: 20, overflow: "hidden" }}>
                  <EventCover
                    title={event.title}
                    category={event.category}
                    variant={i}
                    compact
                  />
                </View>
                <Row
                  style={{
                    justifyContent: "space-between",
                    paddingHorizontal: 2,
                  }}
                >
                  <Txt size={12} color={c.muted} translate={false}>
                    {event.club}
                  </Txt>
                  <Txt
                    size={12}
                    weight="bold"
                    color={c.orange}
                  >{`In ${event.day_offset} days`}</Txt>
                </Row>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        <View>
          <Section
            title="Order ahead"
            action="Pre-order"
            onPress={() => go("/food", "Pre-order")}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 14 }}
          >
            {vendors
              .filter((v) => v.is_open)
              .map((vendor) => (
                <Pressable
                  key={vendor.id}
                  accessibilityRole="button"
                  onPress={() => openDetail("vendor", vendor.id)}
                  style={{ width: wide ? 260 : 166, gap: 7 }}
                >
                  <Image
                    source={photos[vendor.image]}
                    style={{ width: "100%", height: 120, borderRadius: 18 }}
                    accessible={false}
                  />
                  <Txt size={15} weight="bold" translate={false}>
                    {vendor.name}
                  </Txt>
                  <Txt size={12} color={c.muted}>
                    {Math.round(vendor.avg_prep_seconds / 60)} min prep ·{" "}
                    {vendor.queue_length} in queue
                  </Txt>
                </Pressable>
              ))}
          </ScrollView>
        </View>
        <View>
          <Section title="Campus essentials" />
          <View
            style={{
              borderTopWidth: 1,
              borderColor: `${c.ink}20`,
            }}
          >
            {[
              {
                label: "Faculty directory",
                icon: GraduationCap,
                kind: "faculty",
              },
              { label: "Lost & found", icon: Compass, kind: "lost" },
              { label: "My orders", icon: ShoppingBag, kind: "orders" },
            ].map((item, i) => (
              <Pressable
                key={item.kind}
                accessibilityRole="button"
                onPress={() => openDetail(item.kind)}
                style={{
                  minHeight: 58,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  borderTopWidth: i ? 1 : 0,
                  borderColor: c.line,
                }}
              >
                <item.icon size={20} color={c.orange} />
                <Txt size={14} style={{ flex: 1 }}>
                  {item.label}
                </Txt>
                <ChevronRight size={16} color={c.muted} />
              </Pressable>
            ))}
          </View>
        </View>
        <Row style={{ gap: 6 }}>
          <Check size={13} color={c.muted} />
          <Txt size={11} color={c.muted}>
            Local demo · Historical mess reference
          </Txt>
        </Row>
      </View>
    </ScrollView>
  );
}
