import { useState } from "react";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { CalendarDays } from "lucide-react-native";
import { Option, DAYS, TIMES, SLOTS } from "../../lib/planner";
import { Card, Eyebrow, Row, Txt } from "../../ui/primitives";
import { LineTabs, courseTone } from "../../ui/workspace";
import { useLanguage, useTheme } from "../../ui/preferences";
export default function Schedule({ options }: { options: Option[] }) {
  const { colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const compact = useWindowDimensions().width < 1280;
  const [view, setView] = useState("Week grid");
  const [day, setDay] = useState(0);
  const codeAt = (d: number, p: number) =>
    Object.keys(SLOTS).find(
      (s) => SLOTS[s].day === d && SLOTS[s].period === p,
    )!;
  const agenda = options
    .flatMap((o) =>
      o.slot_codes
        .filter((s) => SLOTS[s].day === day)
        .map((s) => ({ o, s, period: SLOTS[s].period })),
    )
    .sort((a, b) => a.period - b.period);
  const shortDay = (d: number) =>
    new Intl.DateTimeFormat(locale, {
      weekday: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(Date.UTC(2026, 9, 19 + d)));
  const grid = (
    <View
      accessibilityLabel={t("Mock weekly timetable")}
      style={{ gap: 4, minWidth: compact ? 0 : 620 }}
    >
      <Row style={{ gap: 4 }}>
        <View style={{ width: compact ? 42 : 54 }} />
        {DAYS.map((name, d) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={t(`Show ${name}`)}
            onPress={() => {
              setDay(d);
              if (!compact) setView("Agenda");
            }}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
              backgroundColor: day === d ? c.ink : "transparent",
            }}
          >
            <Txt
              size={11}
              weight="bold"
              translate={false}
              color={day === d ? c.onInk : c.muted}
            >
              {shortDay(d)}
            </Txt>
          </Pressable>
        ))}
      </Row>
      {TIMES.map((time, p) => (
        <Row key={time} style={{ gap: 4, alignItems: "stretch" }}>
          <View style={{ width: compact ? 42 : 54, paddingTop: 8 }}>
            <Txt size={11} color={c.muted} translate={false}>
              {time.slice(0, 5)}
            </Txt>
          </View>
          {DAYS.map((name, d) => {
            const code = codeAt(d, p);
            const course = options.find((o) => o.slot_codes.includes(code));
            const tone = course ? courseTone(course.course_code) : null;
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${t(name)} ${time} · ${course?.course_title ?? code}`}
                onPress={() => {
                  setDay(d);
                  if (!compact) setView("Agenda");
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: compact ? 44 : 68,
                  padding: compact ? 4 : 8,
                  borderRadius: compact ? 7 : 12,
                  backgroundColor: tone ? tone.bg : `${c.line}27`,
                  borderWidth: 1,
                  borderColor: tone ? `${tone.accent}70` : `${c.line}45`,
                  opacity: pressed ? 0.7 : 1,
                  justifyContent: "center",
                  gap: 2,
                })}
              >
                {course ? (
                  <>
                    <Txt
                      color={tone!.ink}
                      size={11}
                      weight="bold"
                      translate={false}
                      numberOfLines={1}
                    >
                      {compact
                        ? course.course_code.slice(-4)
                        : course.course_code}
                    </Txt>
                    {!compact && (
                      <Txt
                        color={tone!.ink}
                        size={11}
                        translate={false}
                        numberOfLines={1}
                      >
                        {course.venue || code}
                      </Txt>
                    )}
                  </>
                ) : (
                  !compact && (
                    <Txt size={11} color={c.muted} translate={false}>
                      {code}
                    </Txt>
                  )
                )}
              </Pressable>
            );
          })}
        </Row>
      ))}
    </View>
  );
  return (
    <View style={{ gap: 18 }}>
      <LineTabs
        options={["Week grid", "Agenda"]}
        value={view}
        onChange={setView}
      />
      {view === "Week grid" &&
        (compact ? (
          grid
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {grid}
          </ScrollView>
        ))}
      {view === "Agenda" && (
        <Row style={{ gap: 5 }}>
          {DAYS.map((name, d) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={t(`Show ${name}`)}
              onPress={() => setDay(d)}
              style={{
                flex: 1,
                minHeight: 44,
                justifyContent: "center",
                alignItems: "center",
                borderRadius: 12,
                backgroundColor: day === d ? c.ink : c.surface,
              }}
            >
              <Txt
                size={11}
                translate={false}
                color={day === d ? c.onInk : c.muted}
              >
                {shortDay(d)}
              </Txt>
            </Pressable>
          ))}
        </Row>
      )}
      {(view === "Agenda" || compact) && (
        <View style={{ gap: 12 }}>
          <Eyebrow>{DAYS[day]}</Eyebrow>
          {agenda.map(({ o, s, period }) => {
            const tone = courseTone(o.course_code);
            return (
              <Row key={s} style={{ alignItems: "stretch" }}>
                <View style={{ width: 46, paddingTop: 12 }}>
                  <Txt size={12} translate={false}>
                    {TIMES[period].slice(0, 5)}
                  </Txt>
                </View>
                <View
                  style={{
                    flex: 1,
                    padding: 15,
                    borderRadius: 17,
                    backgroundColor: tone.bg,
                    gap: 5,
                    borderLeftWidth: 4,
                    borderColor: tone.accent,
                  }}
                >
                  <Txt
                    size={15}
                    color={tone.ink}
                    weight="heading"
                    translate={false}
                  >
                    {o.course_title}
                  </Txt>
                  <Txt size={11} color={tone.ink} translate={false}>
                    {o.faculty_name} · {o.venue} · {s}
                  </Txt>
                </View>
              </Row>
            );
          })}
          {!agenda.length && (
            <Row style={{ paddingVertical: 22, gap: 14 }}>
              <CalendarDays size={24} color={c.muted} />
              <Txt color={c.muted} size={13}>
                No classes planned for this day.
              </Txt>
            </Row>
          )}
        </View>
      )}
      {!options.length && view === "Week grid" && !compact && (
        <Card style={{ padding: 16 }}>
          <Txt size={13} color={c.muted}>
            Choose a faculty option to see where it fits in your week.
          </Txt>
        </Card>
      )}
      {options.length > 0 && (
        <Row style={{ flexWrap: "wrap", gap: 14 }}>
          {options.map((o) => (
            <Row key={o.id} style={{ gap: 5 }}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 3,
                  backgroundColor: courseTone(o.course_code).accent,
                }}
              />
              <Txt size={11} color={c.muted} translate={false}>
                {o.course_code}
              </Txt>
            </Row>
          ))}
        </Row>
      )}
    </View>
  );
}
