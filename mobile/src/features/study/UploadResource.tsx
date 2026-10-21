import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { router } from "expo-router";
import { useStudy } from "../../data/studyStore";
import { localId, useStore } from "../../data/store";
import { Button, Card, Chips, Field, Tag, Txt } from "../../ui/primitives";
import { saveFile, removeFile } from "../../lib/studyFiles";
const MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export default function UploadResource({ category }: { category: string }) {
  const { commit } = useStudy();
  const { state: demo } = useStore();
  const [kind, setKind] = useState(category === "pyq" ? "PYQ" : "Notes");
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [description, setDescription] = useState("");
  const [exam, setExam] = useState("CAT 1");
  const [tier, setTier] = useState("Free");
  const [price, setPrice] = useState("49");
  const [asset, setAsset] = useState<DocumentPicker.DocumentPickerAsset>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pick() {
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: MIME,
        copyToCacheDirectory: true,
        base64: false,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      if (
        !file.mimeType ||
        !MIME.includes(file.mimeType) ||
        !file.size ||
        file.size > 25 * 1024 * 1024
      )
        throw new Error("Choose a PDF, JPEG, PNG or WebP file up to 25 MB.");
      setAsset(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not choose this file.");
    }
  }
  async function submit() {
    if (busy) return;
    setError("");
    const code = course.trim().toUpperCase();
    if (
      !title.trim() ||
      title.trim().length > 160 ||
      !/^[-A-Z0-9]{2,20}$/.test(code) ||
      description.length > 2000 ||
      !asset
    ) {
      setError("Add a title, course code and file before saving.");
      return;
    }
    let paise = 0;
    if (kind === "Notes" && tier === "Paid") {
      if (!/^\d{1,4}(\.\d{1,2})?$/.test(price)) {
        setError(
          "Set a price from ₹10 to ₹5,000, with up to two decimal places.",
        );
        return;
      }
      const [whole, fraction = ""] = price.split(".");
      paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
      if (paise < 1000 || paise > 500000) {
        setError(
          "Set a price from ₹10 to ₹5,000, with up to two decimal places.",
        );
        return;
      }
    }
    setBusy(true);
    let key: string | undefined;
    try {
      const id = localId();
      key = await saveFile(asset, id);
      const material = {
        id,
        course_code: code,
        title: title.trim(),
        description: description.trim(),
        category: kind === "PYQ" ? ("pyq" as const) : ("notes" as const),
        author: demo.profile.full_name,
        price_paise: paise,
        own: true,
        file_key: key,
        mime_type: asset.mimeType,
        file_name: asset.name,
        exam: kind === "PYQ" ? exam : undefined,
      };
      await commit((s) => ({ ...s, uploads: [material, ...s.uploads] }));
      router.replace({
        pathname: "/detail",
        params: { kind: "study-material", id },
      });
    } catch {
      if (key) await removeFile(key).catch(() => {});
      setError(
        "Could not save the upload. Check device storage and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Tag>DEVICE LIBRARY</Tag>
      <Txt size={30} weight="heading">
        Pass the good notes on.
      </Txt>
      <Txt>
        Save a real file to your device library. Publishing to other students
        will be available when the backend is connected.
      </Txt>
      <Card>
        <Chips options={["PYQ", "Notes"]} value={kind} onChange={setKind} />
        <Field label="Resource title" value={title} onChangeText={setTitle} />
        <Field
          label="Course code"
          value={course}
          onChangeText={setCourse}
          placeholder="CSE3001"
        />
        <Field
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
        />
        {kind === "PYQ" ? (
          <Chips
            options={["CAT 1", "CAT 2", "MTE", "TEE"]}
            value={exam}
            onChange={setExam}
          />
        ) : (
          <>
            <Chips options={["Free", "Paid"]} value={tier} onChange={setTier} />
            {tier === "Paid" && (
              <Field
                label="Price in rupees"
                value={price}
                onChangeText={setPrice}
                keyboardType="numeric"
              />
            )}
          </>
        )}
        <Button
          label={asset ? "Choose a different file" : "Choose PDF or image"}
          onPress={pick}
          variant="secondary"
          disabled={busy}
        />
        {asset && (
          <Txt translate={false}>
            {asset.name} · {((asset.size ?? 0) / 1024 / 1024).toFixed(2)} MB
          </Txt>
        )}
        <Txt size={12}>
          PDF, JPEG, PNG or WebP · up to 25 MB. Only upload material you have
          permission to share.
        </Txt>
        {!!error && <Txt>{error}</Txt>}
        <Button
          label={busy ? "Saving…" : "Save to my library"}
          onPress={submit}
          disabled={busy}
        />
      </Card>
    </>
  );
}
