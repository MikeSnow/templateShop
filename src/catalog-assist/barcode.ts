// Lectura de códigos de barras con la cámara (vídeo en directo o foto).
// Usa la API nativa BarcodeDetector cuando existe (Chrome Android) y ZXing como alternativa.
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

const hints = new Map();
hints.set(DecodeHintType.POSSIBLE_FORMATS, [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.QR_CODE,
]);
hints.set(DecodeHintType.TRY_HARDER, true);

export function createReader() {
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
}

export async function scanFromVideo(video: HTMLVideoElement, deviceId: string | undefined, onCode: (code: string) => void): Promise<IScannerControls> {
  const reader = createReader();
  return reader.decodeFromVideoDevice(deviceId, video, (result) => {
    if (result) onCode(result.getText());
  });
}

/** Intenta leer un código de barras de una imagen (data URL) */
export async function scanFromImage(dataUrl: string): Promise<string | null> {
  // 1) API nativa
  const BD = (window as unknown as { BarcodeDetector?: new (o?: unknown) => { detect(i: ImageBitmapSource): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (BD) {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const bmp = await createImageBitmap(blob);
      const found = await new BD().detect(bmp);
      if (found[0]?.rawValue) return found[0].rawValue;
    } catch {
      /* seguimos con ZXing */
    }
  }
  // 2) ZXing
  try {
    const result = await createReader().decodeFromImageUrl(dataUrl);
    return result.getText();
  } catch {
    return null;
  }
}

export async function listCameras(): Promise<MediaDeviceInfo[]> {
  try {
    return await BrowserMultiFormatReader.listVideoInputDevices();
  } catch {
    return [];
  }
}
