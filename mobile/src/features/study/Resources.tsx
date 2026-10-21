import { useMemo, useState } from "react";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import {
  ArrowUpRight,
  Bookmark,
  Clock3,
  Play,
  Plus,
  X,
} from "lucide-react-native";
import { useStudy } from "../../data/studyStore";
import { Material, notes } from "../../data/studySeed";
import paperData from "../../data/papers.json";
import {
  Button,
  Card,
  Chips,
  Empty,
  Eyebrow,
  IconButton,
  Row,
  SearchField,
  Tag,
  Txt,
} from "../../ui/primitives";
import { useLanguage, useTheme } from "../../ui/preferences";
import { LineTabs, SubjectArt, courseTone } from "../../ui/workspace";
import { openDetail } from "../../ui/shell";
import { money } from "../../lib/domain";
export const papers = paperData as Material[];
export function useMaterials() {
  const { state } = useStudy();
  return useMemo(
    () => [...state.uploads, ...notes, ...papers],
    [state.uploads],
  );
}
const subjects = Object.entries(
  papers.reduce<Record<string, { title: string; count: number }>>(
    (result, paper) => {
      const entry = result[paper.course_code];
      if (entry) entry.count++;
      else result[paper.course_code] = { title: paper.title, count: 1 };
      return result;
    },
    {},
  ),
).sort((a, b) => b[1].count - a[1].count);
export default function Resources() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { state } = useStudy();
  const all = useMaterials();
  const width = useWindowDimensions().width;
  const wide = width >= 1180;
  const phone = width < 600;
  const [tab, setTab] = useState("PYQs");
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("");
  const [exam, setExam] = useState("All exams");
  const [price, setPrice] = useState("All notes");
  const [limit, setLimit] = useState(12);
  const filtered = useMemo(
    () =>
      all.filter(
        (m) =>
          (tab === "PYQs"
            ? m.category === "pyq"
            : tab === "Notes"
              ? m.category === "notes"
              : m.own ||
                state.saved.includes(m.id) ||
                state.receipts.some((r) => r.material_id === m.id)) &&
          (!subject || m.course_code === subject) &&
          `${m.title} ${m.course_code} ${m.description}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()) &&
          (tab !== "PYQs" || exam === "All exams" || m.exam === exam) &&
          (tab !== "Notes" ||
            price === "All notes" ||
            (price === "Free" ? m.price_paise === 0 : m.price_paise > 0)),
      ),
    [all, tab, subject, query, exam, price, state.saved, state.receipts],
  );
  const last = state.attempts[0];
  function changeTab(v: string) {
    setTab(v);
    setSubject("");
    setQuery("");
    setLimit(12);
  }
  const desk = (
    <View style={{ gap: 20 }}>
      <View
        style={{
          backgroundColor: c.dark,
          borderRadius: 14,
          padding: 24,
          gap: 20,
          overflow: "hidden",
        }}
      >
        <Row style={{ justifyContent: "space-between" }}>
          <Eyebrow color="#d3dbe8">YOUR DESK</Eyebrow>
          <Clock3 color="#d3dbe8" size={18} />
        </Row>
        <Txt size={25} weight="heading" color="#fff">
          {last
            ? "A little further, every time."
            : "Make the next paper count."}
        </Txt>
        <Txt color="#d3dbe8" size={13}>
          {last
            ? "Your last session is ready to review."
            : "Open a paper, set a timer, and find the questions that need another look."}
        </Txt>
        <View style={{ height: 1, backgroundColor: "#ffffff25" }} />
        <Row style={{ gap: 26 }}>
          <View>
            <Txt size={28} weight="heading" color="#fff">
              {state.attempts.length}
            </Txt>
            <Txt size={11} color="#d3dbe8">
              Practice sessions
            </Txt>
          </View>
          <View>
            <Txt size={28} weight="heading" color="#fff">
              {state.saved.length}
            </Txt>
            <Txt size={11} color="#d3dbe8">
              Saved resources
            </Txt>
          </View>
        </Row>
        {last && tab !== "My library" && (
          <Button
            label="Review practice"
            variant="secondary"
            onPress={() => openDetail("study-attempt", last.id)}
          />
        )}
      </View>
      <View style={{ padding: 8, gap: 13 }}>
        <Row>
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: c.green,
            }}
          />
          <Txt size={12} weight="bold">
            A library built together
          </Txt>
        </Row>
        <Txt color={c.muted} size={12}>
          Paper files open from PassVitian’s public catalog and need an internet
          connection. Uploads stay on this device.
        </Txt>
        <Button
          label="Upload resource"
          icon={Plus}
          variant="secondary"
          onPress={() =>
            openDetail("study-upload", tab === "PYQs" ? "pyq" : "notes")
          }
        />
      </View>
    </View>
  );
  return (
    <>
      {wide && (
        <View style={{ gap: 3 }}>
          <Txt size={27} weight="heading">
            The study room
          </Txt>
          <Txt color={c.muted} size={13}>
            {papers.length} past papers
          </Txt>
        </View>
      )}
      <Row style={{ justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <LineTabs
            options={["PYQs", "Notes", "My library"]}
            value={tab}
            onChange={changeTab}
          />
        </View>
        <IconButton
          label="Upload resource"
          icon={Plus}
          onPress={() =>
            openDetail("study-upload", tab === "PYQs" ? "pyq" : "notes")
          }
        />
      </Row>
      <Row style={{ alignItems: "flex-start", gap: 28 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 20 }}>
          <SearchField
            value={query}
            onChange={(v) => {
              setQuery(v);
              setSubject("");
              setLimit(12);
            }}
            placeholder="Search course code, subject or title"
          />
          {tab === "PYQs" && !query && (
            <View style={{ gap: 13 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Eyebrow>START WITH A SUBJECT</Eyebrow>
                {!!subject && (
                  <Button
                    label="All subjects"
                    small
                    variant="ghost"
                    onPress={() => setSubject("")}
                  />
                )}
              </Row>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingBottom: 5 }}
              >
                {subjects.slice(0, 8).map(([code, { title, count }]) => {
                  const tone = courseTone(code);
                  return (
                    <Pressable
                      key={code}
                      accessibilityRole="button"
                      accessibilityLabel={t(`Browse ${code}`)}
                      accessibilityState={{ selected: subject === code }}
                      onPress={() => {
                        setSubject((s) => (s === code ? "" : code));
                        setLimit(12);
                      }}
                      style={({ pressed }) => ({
                        width: phone ? 146 : 158,
                        borderRadius: 22,
                        padding: phone ? 14 : 16,
                        backgroundColor: tone.bg,
                        borderWidth: 2,
                        borderColor:
                          subject === code ? tone.ink : "transparent",
                        gap: 8,
                        transform: [{ scale: pressed ? 0.98 : 1 }],
                      })}
                    >
                      <Row style={{ justifyContent: "space-between" }}>
                        <Txt
                          color={tone.ink}
                          size={11}
                          weight="bold"
                          translate={false}
                        >
                          {code}
                        </Txt>
                        <ArrowUpRight color={tone.ink} size={15} />
                      </Row>
                      <SubjectArt code={code} size={phone ? 56 : 86} />
                      <Txt
                        color={tone.ink}
                        weight="heading"
                        size={phone ? 14 : 16}
                        numberOfLines={2}
                        translate={false}
                      >
                        {title}
                      </Txt>
                      <Txt color={tone.ink} size={11}>
                        {count} papers
                      </Txt>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
          {tab === "PYQs" && (
            <Chips
              options={["All exams", "CAT 1", "CAT 2", "MTE", "TEE"]}
              value={exam}
              onChange={(v) => {
                setExam(v);
                setLimit(12);
              }}
            />
          )}
          {tab === "Notes" && (
            <Chips
              options={["All notes", "Free", "Paid"]}
              value={price}
              onChange={(v) => {
                setPrice(v);
                setLimit(12);
              }}
            />
          )}
          <Row style={{ justifyContent: "space-between" }}>
            <Txt weight="bold" size={13}>
              {filtered.length} resources
            </Txt>
            {subject ? (
              <Row>
                <Txt size={12} translate={false}>
                  {subject}
                </Txt>
                <IconButton
                  label="All subjects"
                  icon={X}
                  onPress={() => setSubject("")}
                />
              </Row>
            ) : (
              <Txt size={11} color={c.muted}>
                {tab === "PYQs"
                  ? "PassVitian · 22 Oct 2026"
                  : "Original demo notes & your uploads"}
              </Txt>
            )}
          </Row>
          {tab === "Notes" ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
              {filtered.slice(0, limit).map((m) => {
                const tone = courseTone(m.course_code);
                return (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${m.course_code} · ${m.title} · Notes`}
                    onPress={() => openDetail("study-material", m.id)}
                    style={({ pressed }) => ({
                      flexBasis: 230,
                      flexGrow: 1,
                      borderRadius: 14,
                      overflow: "hidden",
                      backgroundColor: c.surface,
                      opacity: pressed ? 0.8 : 1,
                      boxShadow: "0 5px 18px #10203409",
                    })}
                  >
                    <View
                      style={{
                        padding: 22,
                        backgroundColor: tone.bg,
                        gap: 20,
                        borderLeftWidth: 7,
                        borderColor: tone.accent,
                      }}
                    >
                      <Row style={{ justifyContent: "space-between" }}>
                        <Txt
                          size={11}
                          color={tone.ink}
                          weight="bold"
                          translate={false}
                        >
                          {m.course_code}
                        </Txt>
                        <Bookmark size={16} color={tone.ink} />
                      </Row>
                      <SubjectArt code={m.course_code} size={140} />
                      <Txt
                        color={tone.ink}
                        size={23}
                        weight="heading"
                        translate={false}
                      >
                        {m.title}
                      </Txt>
                    </View>
                    <View style={{ padding: 20, gap: 14 }}>
                      <Txt
                        size={12}
                        color={c.muted}
                        numberOfLines={2}
                        translate={false}
                      >
                        {m.description}
                      </Txt>
                      <Row style={{ justifyContent: "space-between" }}>
                        <Txt size={12} weight="bold">
                          {m.own ? "Your upload" : "Original demo notes"}
                        </Txt>
                        <Tag>
                          {m.price_paise ? money(m.price_paise) : "Free"}
                        </Tag>
                      </Row>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View
              style={{
                borderRadius: 14,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: `${c.line}90`,
                backgroundColor: `${c.surface}dc`,
              }}
            >
              {filtered.slice(0, limit).map((m, i) => {
                const tone = courseTone(m.course_code);
                return (
                  <View
                    key={m.id}
                    style={{
                      borderTopWidth: i ? 1 : 0,
                      borderColor: `${c.line}80`,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${m.course_code} · ${m.title} · ${m.exam ?? "Notes"}`}
                      onPress={() => openDetail("study-material", m.id)}
                      style={({ pressed }) => ({
                        padding: 18,
                        backgroundColor: pressed
                          ? `${c.line}50`
                          : "transparent",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 15,
                      })}
                    >
                      <View
                        style={{
                          width: 54,
                          height: 68,
                          borderRadius: 12,
                          backgroundColor: tone.bg,
                          padding: 8,
                          justifyContent: "space-between",
                          borderBottomWidth: 3,
                          borderColor: tone.accent,
                        }}
                      >
                        <View
                          style={{
                            height: 2,
                            width: 19,
                            backgroundColor: tone.ink,
                            opacity: 0.4,
                          }}
                        />
                        <Txt
                          size={12}
                          weight="bold"
                          color={tone.ink}
                          translate={false}
                        >
                          {m.exam ?? "NOTE"}
                        </Txt>
                        <View
                          style={{
                            height: 2,
                            width: 29,
                            backgroundColor: tone.ink,
                            opacity: 0.2,
                          }}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 5 }}>
                        <Txt
                          color={c.muted}
                          size={11}
                          weight="bold"
                          translate={false}
                        >
                          {m.course_code} · {m.description}
                        </Txt>
                        <Txt
                          size={16}
                          weight="heading"
                          translate={false}
                          numberOfLines={2}
                        >
                          {m.title}
                        </Txt>
                        <Txt size={11} color={c.muted}>
                          {m.own ? "Your upload" : m.author}
                        </Txt>
                      </View>
                      {state.saved.includes(m.id) ? (
                        <Bookmark size={18} color={c.orange} fill={c.orange} />
                      ) : (
                        <ArrowUpRight size={18} color={c.muted} />
                      )}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
          {!filtered.length && (
            <Empty
              title="A little room on the shelf."
              body="Try another search, save a paper, or upload your own notes."
            />
          )}
          {filtered.length > limit && (
            <Button
              label="Show more resources"
              variant="secondary"
              onPress={() => setLimit((l) => l + 12)}
            />
          )}
          {tab === "My library" && state.attempts.length > 0 && (
            <View style={{ gap: 14 }}>
              <Eyebrow>YOUR PRACTICE LOG</Eyebrow>
              {state.attempts.slice(0, 8).map((a) => (
                <Card key={a.id}>
                  <Row>
                    <View
                      style={{
                        padding: 12,
                        borderRadius: 16,
                        backgroundColor: c.lilac,
                      }}
                    >
                      <Play color={c.purple} size={20} />
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Txt weight="bold" translate={false}>
                        {a.title}
                      </Txt>
                      <Txt color={c.muted} size={12}>
                        {
                          a.answers.filter((x) => x.confidence === "Confident")
                            .length
                        }{" "}
                        confident · {a.answers.length} questions
                      </Txt>
                    </View>
                  </Row>
                  <Button
                    label="Review practice"
                    small
                    variant="secondary"
                    onPress={() => openDetail("study-attempt", a.id)}
                  />
                </Card>
              ))}
            </View>
          )}
          {!wide && desk}
        </View>
        {wide && <View style={{ width: 270 }}>{desk}</View>}
      </Row>
    </>
  );
}
