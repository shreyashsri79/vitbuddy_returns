import { useLanguage } from "../../ui/preferences";
export default function PdfView({ url }: { url: string }) {
  const { t } = useLanguage();
  return (
    <iframe
      title={t("Document preview")}
      src={url}
      style={{
        width: "100%",
        height: 620,
        border: 0,
        borderRadius: 12,
        background: "#fff",
      }}
    />
  );
}
