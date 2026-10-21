import { router, useLocalSearchParams } from "expo-router";
import { Check, GraduationCap, MapPin, X } from "lucide-react-native";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { WorkspaceNav, LineTabs, WeekStrip, courseTone } from "../ui/workspace";
import Resources from "./study/Resources";
import FFCS from "./study/FFCS";
import { useCampusNow } from "../lib/useCampusNow";
import { timetable } from "../data/fixtures";
import { todayKey, useStore } from "../data/store";
import { attendance, campusParts, gradeTarget } from "../lib/domain";
import {
  Button,
  Card,
  Chips,
  Empty,
  Eyebrow,
  Field,
  Page,
  Row,
  Section,
  Tag,
  Txt,
} from "../ui/primitives";
import { useLanguage, useTheme } from "../ui/preferences";
export default function Study() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const options = ["Timetable", "Attendance", "Grades", "Resources", "FFCS"];
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = options.includes(params.tab ?? "") ? params.tab! : "Timetable";
  const section = tab === "Resources" || tab === "FFCS" ? tab : "Academics";
  const { state, dispatch, toast } = useStore();
  const { width } = useWindowDimensions();
  const now = useCampusNow();
  const [day, setDay] = useState(campusParts().day);
  const [grade, setGrade] = useState("A");
  const [sgpa, setSgpa] = useState("8.8");
  const totals = state.courses.reduce(
    (acc, course) => ({ a: acc.a + course.attended, t: acc.t + course.total }),
    { a: 0, t: 0 },
  );
  return (
    <Page gap={width >= 1000 ? 20 : 16}>
      <View
        style={{
          flexDirection: width >= 1000 ? "row" : "column",
          justifyContent: "space-between",
          alignItems: width >= 1000 ? "center" : "stretch",
          gap: 14,
        }}
      >
        <View style={{ gap: 4 }}>
          <Txt
            size={width >= 1000 ? 34 : 28}
            weight="heading"
            style={{ letterSpacing: -0.8 }}
          >
            Study
          </Txt>
          <Txt size={13} color={c.muted}>
            Semester {state.profile.semester_index} · {state.courses.length}{" "}
            courses
          </Txt>
        </View>
        <View style={{ width: width >= 1000 ? 460 : "100%" }}>
          <WorkspaceNav
            value={section}
            onChange={(value) =>
              router.setParams({
                tab: value === "Academics" ? "Timetable" : value,
              })
            }
          />
        </View>
      </View>
      {section === "Academics" && (
        <LineTabs
          options={["Timetable", "Attendance", "Grades"]}
          value={tab}
          onChange={(value) => router.setParams({ tab: value })}
        />
      )}
      {tab === "Timetable" && (
        <>
          <WeekStrip value={day} onChange={setDay} now={now} />
          <Row style={{ justifyContent: "space-between" }}>
            <Txt size={19} weight="heading">{`${t(day)}’s lineup`}</Txt>
            <Txt size={12} color={c.muted}>
              DEMO TIMETABLE
            </Txt>
          </Row>
          {(timetable[day] ?? []).map((slot, i) => {
            const course = state.courses[slot.course];
            return (
              <Row key={i} style={{ alignItems: "stretch" }}>
                <View style={{ width: 48, paddingTop: 12, gap: 4 }}>
                  <Txt size={14} weight="bold">
                    {slot.time}
                  </Txt>
                  <Txt size={11} color={c.muted}>
                    {slot.end}
                  </Txt>
                </View>
                <Card
                  style={{
                    flex: 1,
                    borderWidth: 0,
                    borderBottomWidth: 0,
                    borderStartWidth: 3,
                    borderStartColor: courseTone(course.course_code).accent,
                    backgroundColor: "transparent",
                    gap: 10,
                    padding: 17,
                  }}
                >
                  <Row style={{ justifyContent: "space-between" }}>
                    <Tag
                      bg={courseTone(course.course_code).bg}
                      color={courseTone(course.course_code).ink}
                    >
                      {course.course_code}
                    </Tag>
                    <Txt size={12} color={c.muted}>
                      {course.slot_code}
                    </Txt>
                  </Row>
                  <Txt
                    size={19}
                    weight="heading"
                    color={c.ink}
                    translate={false}
                  >
                    {course.course_title}
                  </Txt>
                  <Txt color={c.muted} size={13} translate={false}>
                    {course.faculty_name}
                  </Txt>
                  <Row>
                    <MapPin size={14} color={c.muted} />
                    <Txt size={13} color={c.muted}>
                      {course.room}
                    </Txt>
                    <View style={{ flex: 1 }} />
                    <Txt color={c.muted} size={12}>
                      {course.credits} credits
                    </Txt>
                  </Row>
                </Card>
              </Row>
            );
          })}
          {!timetable[day]?.length && (
            <Empty
              title="A day with a little more room."
              body="No classes scheduled. Catch up, head out, or do absolutely nothing for a bit."
            />
          )}
        </>
      )}
      {tab === "Attendance" && (
        <>
          <Card style={{ backgroundColor: c.sage, borderColor: c.sage }}>
            <Row>
              <View style={{ flex: 1, gap: 8 }}>
                <Eyebrow color={c.green}>Overall attendance</Eyebrow>
                <Txt size={13} color={c.green}>
                  Aim for 75% in every course. We’ll do the maths.
                </Txt>
              </View>
              <Txt
                size={width < 600 ? 34 : 52}
                weight="heading"
                color={c.green}
              >
                {Math.round((totals.a / totals.t) * 100)}
                <Txt size={20} color={c.green}>
                  %
                </Txt>
              </Txt>
            </Row>
          </Card>
          <Txt size={12} color={c.muted}>
            Log today’s class below. Changing your choice replaces today’s
            entry; it never adds a duplicate.
          </Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18 }}>
            {state.courses.map((course) => {
              const result = attendance(course.attended, course.total);
              const mark = state.attendance_logs[`${course.id}:${todayKey()}`];
              return (
                <Card
                  key={course.id}
                  style={{ width: width >= 1100 ? "48%" : "100%", flexGrow: 1 }}
                >
                  <Row style={{ justifyContent: "space-between" }}>
                    <View style={{ flex: 1 }}>
                      <Eyebrow>{course.course_code}</Eyebrow>
                      <Txt size={18} weight="heading" translate={false}>
                        {course.course_title}
                      </Txt>
                    </View>
                    <Txt
                      size={29}
                      weight="heading"
                      color={result.percentage < 75 ? c.orange : c.green}
                    >
                      {result.percentage.toFixed(1)}%
                    </Txt>
                  </Row>
                  <View
                    accessibilityLabel={t(
                      `${result.percentage.toFixed(1)} percent attendance`,
                    )}
                    style={{
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: c.line,
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.min(result.percentage, 100)}%`,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor:
                          result.percentage < 75 ? c.orange : c.green,
                      }}
                    />
                  </View>
                  <Row
                    style={{
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                    }}
                  >
                    <Txt color={c.muted} size={12}>
                      {course.attended} attended / {course.total} classes
                    </Txt>
                    <Tag
                      bg={result.must_attend ? c.peach : c.sage}
                      color={result.must_attend ? c.orange : c.green}
                    >
                      {result.must_attend
                        ? `Attend next ${result.must_attend} to reach 75%`
                        : `Room to miss ${result.can_skip}`}
                    </Tag>
                  </Row>
                  <Row>
                    <Button
                      label={
                        mark === "present"
                          ? "Present · logged"
                          : "Present today"
                      }
                      icon={Check}
                      variant={mark === "present" ? "dark" : "secondary"}
                      small
                      onPress={() => {
                        dispatch({
                          type: "attendance",
                          id: course.id,
                          date: todayKey(),
                          mark: "present",
                        });
                        toast("Today’s attendance saved on this device.");
                      }}
                    />
                    <Button
                      label={
                        mark === "absent" ? "Absent · logged" : "Absent today"
                      }
                      icon={X}
                      variant={mark === "absent" ? "dark" : "secondary"}
                      small
                      onPress={() => {
                        dispatch({
                          type: "attendance",
                          id: course.id,
                          date: todayKey(),
                          mark: "absent",
                        });
                        toast("Today’s attendance saved on this device.");
                      }}
                    />
                  </Row>
                </Card>
              );
            })}
          </View>
        </>
      )}
      {tab === "Grades" && (
        <>
          <Card style={{ backgroundColor: c.dark, borderColor: c.dark }}>
            <Eyebrow color={c.onDark}>A BIGGER PICTURE</Eyebrow>
            <Row style={{ justifyContent: "space-between" }}>
              <View>
                <Txt color={c.white} size={50} weight="heading">
                  8.62
                </Txt>
                <Txt color={c.onDark} size={12}>
                  Current CGPA · 80 credits · Demo records
                </Txt>
              </View>
              <GraduationCap size={56} color={c.onDark} strokeWidth={1.2} />
            </Row>
          </Card>
          <Section title="What are you aiming for?" />
          <Chips
            options={["S", "A", "B", "C", "D", "E"]}
            value={grade}
            onChange={setGrade}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18 }}>
            {state.courses.map((course) => {
              const cutoffs: Record<string, number> = {
                S: 90,
                A: 80,
                B: 70,
                C: 60,
                D: 55,
                E: 50,
              };
              const target = gradeTarget(
                course.earned,
                course.remaining,
                cutoffs[grade],
              );
              return (
                <Card
                  key={course.id}
                  style={{ width: width >= 1100 ? "48%" : "100%", flexGrow: 1 }}
                >
                  <Eyebrow>{course.course_code}</Eyebrow>
                  <Txt size={19} weight="heading" translate={false}>
                    {course.course_title}
                  </Txt>
                  <Row
                    style={{
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                    }}
                  >
                    <Txt color={c.muted} size={12}>
                      {`${course.earned} weighted marks earned · ${course.remaining}% remaining`}
                    </Txt>
                    <Tag
                      bg={target.achievable ? c.sage : c.peach}
                      color={target.achievable ? c.green : c.orange}
                    >
                      {target.achievable
                        ? `Need ${target.required.toFixed(1)}% for ${grade}`
                        : `${grade} is beyond the remaining marks`}
                    </Tag>
                  </Row>
                </Card>
              );
            })}
          </View>
          <Card>
            <Txt size={22} weight="heading">
              A little “what if?”
            </Txt>
            <Txt color={c.muted} size={13}>
              Try a semester GPA for your next 20 credits.
            </Txt>
            <Field
              label="Expected SGPA (0–10)"
              value={sgpa}
              onChangeText={setSgpa}
              keyboardType="numeric"
            />
            {sgpa.trim() &&
            Number.isFinite(Number(sgpa)) &&
            Number(sgpa) >= 0 &&
            Number(sgpa) <= 10 ? (
              <Txt size={25} weight="heading" color={c.green}>
                {((8.62 * 80 + Number(sgpa) * 20) / 100).toFixed(2)} projected
                CGPA
              </Txt>
            ) : (
              <Txt color={c.red}>Enter an SGPA between 0 and 10.</Txt>
            )}
          </Card>
        </>
      )}
      {tab === "Resources" && <Resources />}
      {tab === "FFCS" && <FFCS />}
    </Page>
  );
}
