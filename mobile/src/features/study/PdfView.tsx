import { Button } from "../../ui/primitives";
import { previewFile } from "../../lib/studyFiles";
import { useStore } from "../../data/store";
export default function PdfView({ url }: { url: string }) {
  const { toast } = useStore();
  return (
    <Button
      label="Open document viewer"
      onPress={() => {
        previewFile(url).catch(() =>
          toast("This document could not be opened."),
        );
      }}
    />
  );
}
