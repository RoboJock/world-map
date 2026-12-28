import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const source = join(tmpdir(), "worldcover-overview.tif");
// The WorldCover overview covers 84°N to 60°S, not the full pole-to-pole span.
const sourceNorth = 84;
const sourceSouth = -60;
const width = 12288;
const height = Math.round((width * (sourceNorth - sourceSouth)) / 360);
const { data } = await sharp(source, { limitInputPixels: false })
  .resize(width, height, { fit: "fill", kernel: "nearest" })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

const palette = new Map([
  ["0,100,0", [36, 112, 52]],
  ["255,187,34", [118, 142, 54]],
  ["255,255,76", [154, 176, 68]],
  ["240,150,255", [176, 168, 74]],
  ["250,0,0", [166, 154, 146]],
  ["180,180,180", [214, 188, 132]],
  ["240,240,240", [248, 250, 252]],
  ["0,100,200", [78, 136, 176]],
  ["0,150,160", [62, 126, 108]],
  ["0,207,117", [30, 118, 76]],
  ["250,230,160", [176, 184, 118]],
]);

const ice = [248, 250, 252];
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    const index = (y * width + x) * 4;
    const alpha = data[index + 3];
    if (alpha < 16) {
      data[index + 3] = 0;
      continue;
    }
    const color = palette.get(`${data[index]},${data[index + 1]},${data[index + 2]}`);
    if (!color) {
      data[index + 3] = 0;
      continue;
    }
    data[index] = color[0];
    data[index + 1] = color[1];
    data[index + 2] = color[2];
    data[index + 3] = 255;
  }
}

const mercatorTop = Math.log(Math.tan(Math.PI / 4 + (85 * Math.PI) / 360));
const mercatorBottom = Math.log(Math.tan(Math.PI / 4 + (-85 * Math.PI) / 360));
const mercatorHeight = Math.max(1, Math.round((width * (mercatorTop - mercatorBottom)) / (2 * Math.PI)));
const mercator = Buffer.alloc(width * mercatorHeight * 4);

for (let y = 0; y < mercatorHeight; y += 1) {
  const mercatorY = mercatorTop - ((mercatorTop - mercatorBottom) * y) / Math.max(1, mercatorHeight - 1);
  const latitude = (Math.atan(Math.sinh(mercatorY)) * 180) / Math.PI;
  const sourceY =
    latitude > sourceNorth || latitude < sourceSouth
      ? -1
      : Math.min(height - 1, Math.max(0, Math.round(((sourceNorth - latitude) / (sourceNorth - sourceSouth)) * (height - 1))));
  for (let x = 0; x < width; x += 1) {
    const targetIndex = (y * width + x) * 4;
    if (latitude < sourceSouth) {
      mercator[targetIndex] = ice[0];
      mercator[targetIndex + 1] = ice[1];
      mercator[targetIndex + 2] = ice[2];
      mercator[targetIndex + 3] = 255;
      continue;
    }
    if (sourceY < 0) continue;
    const sourceIndex = (sourceY * width + x) * 4;
    mercator[targetIndex] = data[sourceIndex];
    mercator[targetIndex + 1] = data[sourceIndex + 1];
    mercator[targetIndex + 2] = data[sourceIndex + 2];
    mercator[targetIndex + 3] = data[sourceIndex + 3];
  }
}

await sharp(mercator, { raw: { width, height: mercatorHeight, channels: 4 } })
  .png({ compressionLevel: 9, palette: false })
  .toFile("public/geo/landcover.png");

const info = await sharp("public/geo/landcover.png").metadata();
console.log(info.width, info.height, info.size);
