import { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useMaterials } from "./Resources";
import { DocumentView } from "./MaterialDetail";
import { useStudy } from "../../data/studyStore";
import { localId } from "../../data/store";
import {
  Button,
  Card,
  Chips,
  Empty,
  Eyebrow,
  Field,
  Row,
  Tag,
  Txt,
} from "../../ui/primitives";
import { useTheme } from "../../ui/preferences";
export default function Practice({ id }: { id: string }) {
  const m = useMaterials().find((m) => m.id === id);
  const { commit } = useStudy();
  const { colors: c } = useTheme();
  const [count, setCount] = useState("5");
  const [minutes, setMinutes] = useState("20");
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<
    { answer: string; confidence: string }[]
  >([]);
  const [showPaper, setShowPaper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [started]);
  if (!m || m.category !== "pyq")
    return (
      <Empty
        title="Paper not found"
        body="Choose a PYQ from the study shelf."
      />
    );
  const remaining = Math.max(
    0,
    Number(minutes) * 60 - Math.floor((now - started) / 1000),
  );
  async function finish() {
    if (busy || !m) return;
    setBusy(true);
    try {
      const attempt = {
        id: localId(),
        material_id: id,
        title: m.title,
        completed_at: new Date().toISOString(),
        elapsed: Math.max(0, Math.floor((Date.now() - started) / 1000)),
        answers,
      };
      await commit((s) => ({
        ...s,
        attempts: [attempt, ...s.attempts].slice(0, 100),
      }));
      router.replace({
        pathname: "/detail",
        params: { kind: "study-attempt", id: attempt.id },
      });
    } catch {
      setError(
        "Could not save your practice. Keep this page open and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Tag>SELF-ASSESSMENT</Tag>
      <Txt size={28} weight="heading" translate={false}>
        {m.course_code} · {m.title}
      </Txt>
      <Txt>
        Work through the original paper in order. Assess your own answers using
        class notes or a faculty answer key.
      </Txt>
      {!started ? (
        <Card>
          <Field
            label="Number of questions (1–30)"
            value={count}
            onChangeText={setCount}
            keyboardType="numeric"
          />
          <Field
            label="Practice time in minutes (1–180)"
            value={minutes}
            onChangeText={setMinutes}
            keyboardType="numeric"
          />
          <Txt size={12}>
            Answers are saved when you finish. Keep this page open during
            practice.
          </Txt>
          <Button
            label="Start practice"
            onPress={() => {
              if (
                !/^\d+$/.test(count) ||
                Number(count) < 1 ||
                Number(count) > 30 ||
                !/^\d+$/.test(minutes) ||
                Number(minutes) < 1 ||
                Number(minutes) > 180
              ) {
                setError("Choose 1–30 questions and 1–180 minutes.");
                return;
              }
              setError("");
              setAnswers(
                Array.from({ length: Number(count) }, () => ({
                  answer: "",
                  confidence: "Needs revision",
                })),
              );
              setStarted(Date.now());
              setNow(Date.now());
              setShowPaper(true);
            }}
          />
        </Card>
      ) : (
        <>
          <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <Eyebrow>
              Question {index + 1} of {answers.length}
            </Eyebrow>
            <Tag
              bg={remaining ? c.sage : c.peach}
              color={remaining ? c.green : c.orange}
            >
              {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, "0")} remaining
            </Tag>
          </Row>
          {!remaining && (
            <Txt>
              Time is up. Finish when you’re ready; your answers are still here.
            </Txt>
          )}
          <Card>
            <Field
              label="Your answer or working"
              value={answers[index].answer}
              onChangeText={(answer) =>
                setAnswers((a) =>
                  a.map((x, i) => (i === index ? { ...x, answer } : x)),
                )
              }
              multiline
            />
            <Txt weight="bold">How did that feel?</Txt>
            <Chips
              options={["Confident", "Unsure", "Needs revision"]}
              value={answers[index].confidence}
              onChange={(confidence) =>
                setAnswers((a) =>
                  a.map((x, i) => (i === index ? { ...x, confidence } : x)),
                )
              }
            />
            <Row style={{ justifyContent: "space-between" }}>
              <Button
                label="Previous question"
                variant="secondary"
                disabled={index === 0 || busy}
                onPress={() => setIndex((i) => i - 1)}
              />
              <Button
                label="Next question"
                disabled={index === answers.length - 1 || busy}
                onPress={() => setIndex((i) => i + 1)}
              />
            </Row>
          </Card>
          <Button
            label={busy ? "Saving…" : "Finish and save practice"}
            onPress={finish}
            disabled={busy}
          />
        </>
      )}
      {!!error && <Txt>{error}</Txt>}
      <Button
        label={showPaper ? "Hide question paper" : "Show question paper"}
        variant="secondary"
        onPress={() => setShowPaper((v) => !v)}
      />
      {showPaper && <DocumentView material={m} />}
    </>
  );
}
export function AttemptReview({ id }: { id: string }) {
  const { state } = useStudy();
  const { colors: c } = useTheme();
  const attempt = state.attempts.find((a) => a.id === id);
  if (!attempt)
    return (
      <Empty
        title="Practice not found"
        body="Your completed sessions appear in My library."
      />
    );
  return (
    <>
      <Tag>PRACTICE COMPLETE</Tag>
      <Txt size={30} weight="heading">
        One paper closer.
      </Txt>
      <Txt translate={false}>{attempt.title}</Txt>
      <Card style={{ backgroundColor: c.sage }}>
        <Txt size={28} weight="heading" color={c.green}>
          {attempt.answers.filter((a) => a.confidence === "Confident").length} /{" "}
          {attempt.answers.length} confident
        </Txt>
        <Txt color={c.green}>Self-assessed, not an exam score.</Txt>
        <Txt>{Math.floor(attempt.elapsed / 60)} minutes practised</Txt>
      </Card>
      {attempt.answers.map((a, i) => (
        <Card key={i}>
          <Row style={{ justifyContent: "space-between" }}>
            <Eyebrow>Question {i + 1}</Eyebrow>
            <Tag>{a.confidence}</Tag>
          </Row>
          <Txt translate={false}>{a.answer || "—"}</Txt>
        </Card>
      ))}
      <View>
        <Button
          label="Back to resources"
          onPress={() =>
            router.replace({ pathname: "/study", params: { tab: "Resources" } })
          }
        />
      </View>
    </>
  );
}
