import { useEffect, useRef, useState } from "react";
import { Image, Platform, View } from "react-native";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { ImagePlus, RotateCw, ScanLine, Trash2 } from "lucide-react-native";
import { useStudy } from "../../data/studyStore";
import { localId, useStore } from "../../data/store";
import {
  parseTimetableScan,
  reviewedScanOptions,
  ScanEntry,
} from "../../lib/timetableScan";
import { scanWithGemini } from "../../lib/cloudTimetableScan";
import { scanImageData } from "../../lib/scanImage";
import { Button, Eyebrow, Field, Row, Tag, Txt } from "../../ui/primitives";
import { useLanguage, useTheme } from "../../ui/preferences";
import LocalOcrEngine from "./LocalOcrEngine";
import type { Crop, OcrMessage, OcrRequest } from "./ocrTypes";

export default function ScanTimetable() {
  const { state, commit } = useStudy();
  const { toast } = useStore();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [image, setImage] = useState("");
  const [preview, setPreview] = useState("");
  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState({
    top: "0",
    right: "0",
    bottom: "0",
    left: "0",
  });
  const [adjustCrop, setAdjustCrop] = useState(false);
  const [request, setRequest] = useState<OcrRequest | null>(null);
  const [mode, setMode] = useState<"local" | "gemini">("local");
  const [cloudSending, setCloudSending] = useState(false);
  const cloudController = useRef<AbortController | null>(null);
  const activeId = useRef("");
  const alive = useRef(true);
  const locked = useRef(false);
  const [progress, setProgress] = useState(0);
  const [entries, setEntries] = useState<ScanEntry[] | null>(null);
  const [source, setSource] = useState("");
  const [name, setName] = useState("Scanned timetable");
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cloudController.current?.abort();
      activeId.current = "";
    };
  }, []);
  useEffect(() => {
    if (!request) return;
    const timer = setTimeout(() => {
      activeId.current = "";
      cloudController.current?.abort();
      setCloudSending(false);
      setRequest(null);
      setError(
        "Scanning took too long. Try a clearer crop or a smaller image.",
      );
    }, 120000);
    return () => clearTimeout(timer);
  }, [request]);
  async function chooseImage() {
    if (locked.current || request) return;
    locked.current = true;
    setPicking(true);
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/png", "image/jpeg", "image/webp"],
        // Android's picker cache can sit outside Expo Go's project scope.
        // Keep its URI grant and copy into our own scoped cache when reading.
        copyToCacheDirectory: Platform.OS !== "android",
        base64: false,
      });
      if (result.canceled) return;
      const data = await scanImageData(result.assets[0]);
      if (!alive.current) return;
      setImage(data);
      setPreview("");
      setEntries(null);
      setSource("");
      setRotation(0);
      setCrop({ top: "0", right: "0", bottom: "0", left: "0" });
      setReviewed(false);
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "The selected image could not be read.",
        );
    } finally {
      locked.current = false;
      if (alive.current) setPicking(false);
    }
  }
  function scan() {
    if (!image || request || locked.current) return;
    const values = Object.fromEntries(
      Object.entries(crop).map(([key, value]) => [key, Number(value)]),
    ) as Crop;
    if (
      Object.values(crop).some((v) => !v.trim()) ||
      Object.values(values).some((v) => !Number.isFinite(v) || v < 0 || v > 40)
    ) {
      setError("Crop values must be between 0 and 40 percent.");
      return;
    }
    const id = localId();
    activeId.current = id;
    setError("");
    setEntries(null);
    setPreview("");
    setSource("");
    setProgress(0);
    setReviewed(false);
    setCloudSending(false);
    setRequest({
      type: "scan",
      id,
      image,
      rotation,
      crop: values,
      prepare_only: mode === "gemini",
    });
  }
  async function sendPreparedImage(id: string, prepared: string) {
    const controller = new AbortController();
    cloudController.current = controller;
    setCloudSending(true);
    try {
      const detected = await scanWithGemini(prepared, controller.signal);
      if (!alive.current || activeId.current !== id) return;
      setEntries(detected);
    } catch (error) {
      if (!alive.current || activeId.current !== id) return;
      setError(
        error instanceof Error
          ? error.message
          : "The timetable could not be interpreted.",
      );
    } finally {
      if (cloudController.current === controller)
        cloudController.current = null;
      if (alive.current && activeId.current === id) {
        activeId.current = "";
        setCloudSending(false);
        setRequest(null);
      }
    }
  }
  function receive(message: OcrMessage) {
    if (!alive.current || message.id !== activeId.current) return;
    if (
      message.type === "prepared" &&
      message.image &&
      message.id &&
      request?.prepare_only &&
      !cloudController.current
    ) {
      void sendPreparedImage(message.id, message.image);
      return;
    }
    if (message.type === "progress")
      setProgress(
        Math.round(Math.max(0, Math.min(1, message.progress ?? 0)) * 100),
      );
    if (message.type === "preview" && message.image) setPreview(message.image);
    if (message.type === "error") {
      activeId.current = "";
      setRequest(null);
      setError(
        message.message ?? "The image could not be read on this device.",
      );
    }
    if (message.type === "result" && message.result) {
      activeId.current = "";
      setRequest(null);
      try {
        setEntries(parseTimetableScan(message.result));
        setSource(message.result.text);
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "The timetable could not be interpreted.",
        );
      }
    }
  }
  function change(id: string, key: keyof ScanEntry, value: string) {
    setReviewed(false);
    setError("");
    setEntries(
      (current) =>
        current?.map((entry) =>
          entry.id === id ? { ...entry, [key]: value } : entry,
        ) ?? null,
    );
  }
  async function save() {
    if (locked.current || !reviewed || !entries) return;
    locked.current = true;
    setSaving(true);
    setError("");
    try {
      if (!name.trim() || name.trim().length > 80)
        throw new Error("Name this timetable using 1 to 80 characters.");
      const options = reviewedScanOptions(entries, state.credit_limit).map(
        (option) => ({ ...option, id: localId() }),
      );
      await commit((current) => {
        // Recheck the current credit limit inside the serialized write.
        reviewedScanOptions(entries, current.credit_limit);
        const backup = current.draft.length
          ? [
              {
                id: localId(),
                name: t("Before image import"),
                options: current.draft,
                credit_limit: current.credit_limit,
              },
            ]
          : [];
        return {
          ...current,
          draft: options,
          catalog: [...current.catalog, ...options],
          plans: [
            {
              id: localId(),
              name: name.trim(),
              options,
              credit_limit: current.credit_limit,
            },
            ...backup,
            ...current.plans,
          ],
        };
      });
      if (!alive.current) return;
      toast(
        "Scanned timetable saved. Your previous draft is kept in Saved plans.",
      );
      router.replace({ pathname: "/study", params: { tab: "FFCS" } });
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "The timetable could not be saved. Try again.",
        );
    } finally {
      locked.current = false;
      if (alive.current) setSaving(false);
    }
  }
  return (
    <>
      <Eyebrow>FROM IMAGE TO YOUR WEEK</Eyebrow>
      <Txt size={32} weight="heading">
        Scan your timetable.
      </Txt>
      <Txt color={c.muted}>
        Choose a clear timetable screenshot or photo with course names and slot
        codes. Pick local scanning or send a crop to Gemini for help reading the
        layout.
      </Txt>
      <Row style={{ flexWrap: "wrap" }}>
        <Button
          label="On this device"
          variant={mode === "local" ? "primary" : "secondary"}
          disabled={!!request || saving}
          onPress={() => {
            setMode("local");
            setError("");
          }}
        />
        <Button
          label="Gemini AI"
          variant={mode === "gemini" ? "primary" : "secondary"}
          disabled={!!request || saving}
          onPress={() => {
            setMode("gemini");
            setError("");
          }}
        />
      </Row>
      <Tag bg={c.sage}>
        {mode === "local"
          ? "LOCAL OCR · REVIEW BEFORE SAVING"
          : "GEMINI AI · REVIEW BEFORE SAVING"}
      </Tag>
      <Txt size={12} color={c.muted}>
        {mode === "local"
          ? "Recognition runs on your device; the image is never uploaded."
          : "Send to Gemini uploads your cropped image through VITBuddy to Google. Free-tier content may be used to improve Google's products. Crop out personal details before sending. Internet access and available quota are required."}
      </Txt>
      <Txt size={12} color={c.muted}>
        The scanner loads with the app. Include the course list and credits
        where possible. Only verified theory slots can be saved for now.
      </Txt>
      <Button
        label={
          picking
            ? "Opening images…"
            : image
              ? "Choose another image"
              : "Choose timetable image"
        }
        icon={ImagePlus}
        onPress={() => void chooseImage()}
        disabled={picking || !!request || saving}
      />
      {!!image && (
        <>
          <View
            style={{
              height: 280,
              overflow: "hidden",
              justifyContent: "center",
              backgroundColor: c.surface,
              borderRadius: 12,
            }}
          >
            <Image
              source={{ uri: preview || image }}
              style={{
                width: "100%",
                height: 260,
                backgroundColor: c.surface,
                transform: preview ? [] : [{ rotate: `${rotation}deg` }],
                borderRadius: 12,
              }}
              resizeMode="contain"
              accessibilityLabel="Timetable image preview"
            />
          </View>
          {!request && (
            <Row style={{ flexWrap: "wrap" }}>
              <Button
                small
                variant="secondary"
                label="Rotate image"
                icon={RotateCw}
                disabled={saving}
                onPress={() => {
                  setRotation((r) => (r + 90) % 360);
                  setPreview("");
                  setEntries(null);
                  setReviewed(false);
                }}
              />
              <Button
                small
                variant="secondary"
                label={adjustCrop ? "Hide crop settings" : "Adjust crop"}
                disabled={saving}
                onPress={() => setAdjustCrop((v) => !v)}
              />
            </Row>
          )}
          {adjustCrop && !request && (
            <View style={{ gap: 12 }}>
              <Txt size={12} color={c.muted}>
                Trim each edge after rotation, from 0 to 40 percent. The scanned
                preview shows the resulting crop.
              </Txt>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {(
                  [
                    ["top", "Top crop (%)"],
                    ["right", "Right crop (%)"],
                    ["bottom", "Bottom crop (%)"],
                    ["left", "Left crop (%)"],
                  ] as const
                ).map(([key, label]) => (
                  <View key={key} style={{ width: "46%", flexGrow: 1 }}>
                    <Field
                      label={label}
                      value={crop[key]}
                      keyboardType="numeric"
                      onChangeText={(value) => {
                        if (saving) return;
                        setCrop((current) => ({ ...current, [key]: value }));
                        setEntries(null);
                        setPreview("");
                        setReviewed(false);
                      }}
                    />
                  </View>
                ))}
              </View>
            </View>
          )}
          {request ? (
            <>
              <Txt weight="bold">
                {request.prepare_only
                  ? cloudSending
                    ? "Gemini is reading your timetable…"
                    : "Preparing your image on this device…"
                  : progress
                    ? `Reading timetable · ${progress}%`
                    : "Starting the local scanner…"}
              </Txt>
              <Button
                label="Cancel scan"
                variant="secondary"
                onPress={() => {
                  activeId.current = "";
                  cloudController.current?.abort();
                  cloudController.current = null;
                  setCloudSending(false);
                  setRequest(null);
                  setError("");
                }}
              />
              {!cloudSending && (
                <LocalOcrEngine
                  key={request.id}
                  request={request}
                  onMessage={receive}
                />
              )}
            </>
          ) : (
            <Button
              label={
                mode === "gemini"
                  ? "Send to Gemini"
                  : entries
                    ? "Scan again"
                    : "Read timetable"
              }
              icon={ScanLine}
              disabled={saving}
              onPress={scan}
            />
          )}
        </>
      )}
      {entries !== null && (
        <>
          <Txt size={25} weight="heading">
            Review detected courses
          </Txt>
          <Txt color={c.muted}>
            Check every course against the image. Missing credits and
            unsupported slots must be corrected before saving.
          </Txt>
          <Field
            label="Timetable name"
            value={name}
            onChangeText={(value) => {
              if (!saving) setName(value);
            }}
          />
          {!entries.length && (
            <Txt color={c.orange}>
              No course rows were found. Try a clearer image, or add the missing
              rows below.
            </Txt>
          )}
          {entries.map((entry, index) => (
            <View
              key={entry.id}
              style={{
                borderTopWidth: 2,
                borderColor: c.line,
                paddingTop: 18,
                gap: 14,
              }}
            >
              <Row style={{ justifyContent: "space-between" }}>
                <Txt weight="bold">Course {index + 1}</Txt>
                <Button
                  small
                  variant="ghost"
                  label="Remove row"
                  icon={Trash2}
                  disabled={saving}
                  onPress={() => {
                    setEntries(
                      (current) =>
                        current?.filter((row) => row.id !== entry.id) ?? [],
                    );
                    setReviewed(false);
                  }}
                />
              </Row>
              {entry.warnings.map((warning) => (
                <Txt key={warning} size={12} color={c.orange}>
                  {warning}
                </Txt>
              ))}
              {!!entry.source && (
                <View style={{ gap: 4 }}>
                  <Eyebrow>TEXT FROM IMAGE</Eyebrow>
                  <Txt size={12} color={c.muted} translate={false}>
                    {entry.source}
                  </Txt>
                </View>
              )}
              {(
                [
                  ["course_code", "Course code"],
                  ["course_title", "Course title"],
                  ["faculty_name", "Faculty name"],
                  ["slots", "Slot codes"],
                  ["venue", "Room / venue"],
                  ["credits", "Credits"],
                ] as const
              ).map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  value={entry[key]}
                  keyboardType={key === "credits" ? "numeric" : undefined}
                  onChangeText={(value) => {
                    if (!saving) change(entry.id, key, value);
                  }}
                />
              ))}
            </View>
          ))}
          <Button
            label="Add missing course"
            variant="secondary"
            disabled={saving || entries.length >= 40}
            onPress={() => {
              setEntries((current) => [
                ...(current ?? []),
                {
                  id: localId(),
                  course_code: "",
                  course_title: "",
                  faculty_name: "",
                  slots: "",
                  venue: "",
                  credits: "",
                  source: "",
                  warnings: [],
                },
              ]);
              setReviewed(false);
            }}
          />
          {!!source && (
            <View style={{ gap: 6 }}>
              <Eyebrow>FULL EXTRACTED TEXT</Eyebrow>
              <Txt size={12} color={c.muted} translate={false}>
                {source}
              </Txt>
            </View>
          )}
          <Button
            label={
              reviewed
                ? "Image and courses checked"
                : "I checked these courses against the image"
            }
            variant="secondary"
            disabled={saving || !entries.length}
            onPress={() => setReviewed((v) => !v)}
          />
          <Txt size={12} color={c.muted}>
            This fills your FFCS draft and saves a named plan. Your previous
            draft is backed up in Saved plans.
          </Txt>
          <Button
            label={saving ? "Saving timetable…" : "Use this timetable"}
            disabled={!reviewed || saving || !entries.length}
            onPress={() => void save()}
          />
        </>
      )}
      {!!error && <Txt color={c.red}>{error}</Txt>}
    </>
  );
}
