import type { ScanResult } from "../../lib/timetableScan";
export type Crop = { top: number; right: number; bottom: number; left: number };
export type OcrRequest = {
  type: "scan";
  id: string;
  image: string;
  rotation: number;
  crop: Crop;
  prepare_only?: boolean;
};
export type OcrMessage = {
  source: "vitbuddy-local-ocr";
  id?: string;
  type: "ready" | "progress" | "preview" | "prepared" | "result" | "error";
  progress?: number;
  image?: string;
  width?: number;
  height?: number;
  result?: ScanResult;
  message?: string;
};
export type EngineProps = {
  request: OcrRequest;
  onMessage: (message: OcrMessage) => void;
};
