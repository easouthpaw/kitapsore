import { isbnOk } from "./store";

export function isBookBarcode(value: string) {
  return /^97[89]\d{10}$/.test(value) && isbnOk(value);
}

export async function scanPhoto(canvas: HTMLCanvasElement) {
  const { BrowserMultiFormatReader } = await import("@zxing/browser");
  const scanner = new BrowserMultiFormatReader();
  function read(image: HTMLCanvasElement) {
    try {
      const result = scanner.decodeFromCanvas(image).getText();
      if (isBookBarcode(result)) return result;
    } catch {
      // The bars may be horizontal in a portrait photo.
    }
  }
  const first = read(canvas);
  if (first) return first;
  const turned = document.createElement("canvas");
  turned.width = canvas.height;
  turned.height = canvas.width;
  const context = turned.getContext("2d")!;
  context.translate(turned.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(canvas, 0, 0);
  return read(turned);
}
