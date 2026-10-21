import { useEffect, useState } from "react";
import { Image, Linking, View } from "react-native";
import { Bookmark, ExternalLink, Play } from "lucide-react-native";
import { useMaterials } from "./Resources";
import { useStudy } from "../../data/studyStore";
import { useStore } from "../../data/store";
import { Material } from "../../data/studySeed";
import {
  Button,
  Card,
  Empty,
  Eyebrow,
  Row,
  Tag,
  Txt,
} from "../../ui/primitives";
import { useTheme } from "../../ui/preferences";
import { fileURL, releaseURL } from "../../lib/studyFiles";
import { money } from "../../lib/domain";
import { openDetail } from "../../ui/shell";
import PdfView from "./PdfView";
export function DocumentView({ material: m }: { material: Material }) {
  const [url, setURL] = useState(m.url ?? "");
  const [error, setError] = useState("");
  const [ratio, setRatio] = useState(0.7);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    let objectURL = "";
    if (m.file_key)
      fileURL(m.file_key)
        .then((value) => {
          objectURL = value;
          if (active) setURL(value);
          else releaseURL(value);
        })
        .catch(() => {
          if (active) setError("This file is no longer on this device.");
        });
    return () => {
      active = false;
      if (objectURL) releaseURL(objectURL);
    };
  }, [m.file_key]);
  if (m.body)
    return (
      <Card>
        <Txt translate={false} size={16} style={{ lineHeight: 28 }}>
          {m.body}
        </Txt>
      </Card>
    );
  if (error) return <Empty title="The file couldn’t open." body={error} />;
  if (!url) return <Txt>Loading document…</Txt>;
  if (m.mime_type === "application/pdf") return <PdfView url={url} />;
  if (m.mime_type?.includes("heic"))
    return (
      <Txt>
        This image format cannot be previewed here. Use the source link to open
        the original.
      </Txt>
    );
  return (
    <View style={{ gap: 10 }}>
      {!loaded && <Txt>Loading document…</Txt>}
      <Image
        accessibilityLabel={m.title}
        source={{ uri: url }}
        resizeMode="contain"
        style={{
          width: "100%",
          aspectRatio: ratio,
          borderRadius: 12,
          backgroundColor: "#fff",
        }}
        onLoad={(event) => {
          const native = event.nativeEvent as {
            source?: { width: number; height: number };
            target?: { naturalWidth: number; naturalHeight: number };
          };
          const width = native.source?.width ?? native.target?.naturalWidth;
          const height = native.source?.height ?? native.target?.naturalHeight;
          if (width && height) setRatio(width / height);
          setLoaded(true);
        }}
        onError={() =>
          setError(
            "The image could not load. Check your connection or open the source link.",
          )
        }
      />
    </View>
  );
}
export default function MaterialDetail({ id }: { id: string }) {
  const m = useMaterials().find((m) => m.id === id);
  const { state, commit } = useStudy();
  const { toast } = useStore();
  const { colors: c } = useTheme();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!m)
    return (
      <Empty
        title="Resource not found"
        body="Return to the study shelf to choose another resource."
      />
    );
  const receipt = state.receipts.find((r) => r.material_id === id);
  const unlocked = !m.price_paise || m.own || !!receipt;
  const saved = state.saved.includes(id);
  async function buy() {
    if (!m || busy) return;
    setBusy(true);
    try {
      await commit((s) => ({
        ...s,
        receipts: s.receipts.some((r) => r.material_id === id)
          ? s.receipts
          : [
              {
                material_id: id,
                title: m.title,
                price_paise: m.price_paise,
                created_at: new Date().toISOString(),
              },
              ...s.receipts,
            ],
      }));
      setConfirm(false);
    } catch {
      toast("Could not save the purchase. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Row style={{ flexWrap: "wrap" }}>
        <Tag>{m.course_code}</Tag>
        <Tag bg={c.lilac} color={c.purple}>
          {m.exam ?? "Notes"}
        </Tag>
        <View style={{ flex: 1 }} />
        <Button
          label={saved ? "Saved to library" : "Save resource"}
          icon={Bookmark}
          small
          variant="secondary"
          onPress={() => {
            commit((s) => ({
              ...s,
              saved: s.saved.includes(id)
                ? s.saved.filter((x) => x !== id)
                : [id, ...s.saved],
            })).catch(() => toast("Could not save this resource."));
          }}
        />
      </Row>
      <Txt size={32} weight="heading" translate={false}>
        {m.title}
      </Txt>
      <Txt translate={false} color={c.muted}>
        {m.author} · {m.description}
      </Txt>
      {m.url && (
        <>
          <Button
            label="Open original paper"
            icon={ExternalLink}
            variant="secondary"
            onPress={() => {
              Linking.openURL(m.url!).catch(() =>
                toast("Could not open this link."),
              );
            }}
          />
          <Txt size={12} color={c.muted}>
            Source: PassVitian. The original file needs internet. Practice is
            self-assessed; no official answer key is supplied.
          </Txt>
        </>
      )}
      {m.category === "pyq" && (
        <Card style={{ backgroundColor: c.lilac, borderColor: c.lilac }}>
          <Eyebrow color={c.purple}>TURN A PAPER INTO PRACTICE</Eyebrow>
          <Txt size={23} weight="heading">
            A question at a time.
          </Txt>
          <Txt>
            Keep the paper beside you, write your answers, and mark what needs
            another look.
          </Txt>
          <Button
            label="Practise this paper"
            icon={Play}
            onPress={() => openDetail("study-practice", id)}
          />
        </Card>
      )}
      {unlocked ? (
        <>
          {receipt && (
            <Tag>
              Demo purchase saved · {money(receipt.price_paise)} · no charge
            </Tag>
          )}
          {m.own && <Tag>Your upload · only on this device</Tag>}
          <DocumentView material={m} />
        </>
      ) : (
        <Card>
          <Eyebrow>NOTES PREVIEW</Eyebrow>
          <Txt size={24} weight="heading">
            {money(m.price_paise)}
          </Txt>
          <Txt>
            This is an original demo document. Try the purchase flow to unlock
            it locally. No payment is taken.
          </Txt>
          {confirm ? (
            <>
              <Txt>Confirm a demo purchase of {money(m.price_paise)}?</Txt>
              <Button
                label={busy ? "Saving…" : "Confirm demo purchase"}
                disabled={busy}
                onPress={buy}
              />
              <Button
                label="Cancel"
                variant="ghost"
                disabled={busy}
                onPress={() => setConfirm(false)}
              />
            </>
          ) : (
            <Button label="Buy notes · demo" onPress={() => setConfirm(true)} />
          )}
        </Card>
      )}
    </>
  );
}
