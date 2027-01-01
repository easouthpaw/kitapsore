import { straighten, type Corners, type Pixels } from "./perspective";

self.onmessage = ({
  data,
}: MessageEvent<{ source: Pixels; corners: Corners }>) => {
  const result = straighten(data.source, data.corners);
  self.postMessage(result, { transfer: [result.data.buffer] });
};
