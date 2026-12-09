#!/usr/bin/env node
/**
 * Optional standalone image optimisation helper for Samiya weds Riyaz.
 * The website runs directly from static files and never depends on this script.
 *
 * Usage:
 *   node scripts/optimize-images.mjs
 *
 * Reads master photos from public/assets/images/ (keeping originals untouched),
 * prioritising DSC00367.JPG first, generates subtle balanced WebP variants at
 * 480, 768, 1080, and 1600px wide plus a 1080px JPEG fallback in
 * public/assets/images/optimized/, creates a 1200x630 crop-safe OG preview
 * at public/assets/og-preview.jpg, and writes slides-manifest.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const IMAGES_DIR = path.join(ROOT, 'public', 'assets', 'images');
const OUT_DIR = path.join(IMAGES_DIR, 'optimized');
const MANIFEST_PATH = path.join(IMAGES_DIR, 'slides-manifest.json');
const OG_PATH = path.join(ROOT, 'public', 'assets', 'og-preview.jpg');
const PRIMARY_NAME = 'DSC00367.JPG';
const WIDTHS = [480, 768, 1080, 1600];
const IMAGE_RE = /\.(jpe?g|png)$/i;

async function readDimensions(filePath) {
  const metadata = await sharp(filePath).metadata();
  let { width, height } = metadata;
  if (metadata.orientation >= 5 && metadata.orientation <= 8) {
    [width, height] = [height, width];
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`Could not read dimensions for ${filePath}`);
  }
  return { width, height };
}

async function run() {
  if (!fs.existsSync(IMAGES_DIR)) {
    console.error(`Directory not found: ${IMAGES_DIR}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(IMAGES_DIR)
    .filter((name) => IMAGE_RE.test(name))
    .sort((a, b) => {
      if (a.toUpperCase() === PRIMARY_NAME) return -1;
      if (b.toUpperCase() === PRIMARY_NAME) return 1;
      return a.localeCompare(b, undefined, { numeric: true });
    });

  if (files.length === 0) {
    console.log('No master images found in public/assets/images/. Nothing changed.');
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const slides = [];

  for (let i = 0; i < files.length; i++) {
    const filename = files[i];
    const srcPath = path.join(IMAGES_DIR, filename);
    const stem = filename.replace(/\.[^.]+$/, '');
    const { width, height } = await readDimensions(srcPath);
    const webpSet = [];

    for (const targetW of WIDTHS) {
      if (targetW > width && targetW !== WIDTHS[0]) continue;
      const outName = `${stem}-${targetW}.webp`;
      const outPath = path.join(OUT_DIR, outName);
      const quality = i === 0 && targetW <= 768 ? '78' : '82';
      // Subtle editorial balancing: gentle exposure/contrast, warm natural tones, crisp sharpening
      await sharp(srcPath)
        .rotate()
        .resize({ width: targetW, withoutEnlargement: true })
        .modulate({ brightness: 1.02, saturation: 1.03 })
        .sharpen(0.75, 0.6, 0.02)
        .webp({ quality: Number(quality) })
        .toFile(outPath);
      webpSet.push({ width: targetW, src: `./assets/images/optimized/${outName}` });
    }

    const fallbackW = Math.min(width, 1080);
    const jpegName = `${stem}-1080.jpg`;
    const jpegPath = path.join(OUT_DIR, jpegName);
    await sharp(srcPath)
      .rotate()
      .resize({ width: fallbackW, withoutEnlargement: true })
      .modulate({ brightness: 1.02, saturation: 1.03 })
      .sharpen(0.75, 0.6, 0.02)
      .jpeg({ quality: 82, chromaSubsampling: '4:2:0', progressive: true })
      .toFile(jpegPath);

    slides.push({
      id: stem,
      alt: 'Samiya and Riyaz',
      width,
      height,
      focal: '50% 24%',
      fallback: `./assets/images/optimized/${jpegName}`,
      webp: webpSet,
    });

    if (i === 0) {
      // Crop-safe 1200x630 Open Graph share card biased toward upper third for portraits
      await sharp(srcPath)
        .rotate()
        .resize(1200, 630, { fit: 'cover', position: 'north' })
        .modulate({ brightness: 1.02, saturation: 1.02 })
        .jpeg({ quality: 84 })
        .toFile(OG_PATH);
    }
  }

  fs.writeFileSync(
    MANIFEST_PATH,
    JSON.stringify({ generatedAt: new Date().toISOString(), slides }, null, 2) + '\n',
    'utf8'
  );
  console.log(`Optimised ${slides.length} photo(s) and updated slides-manifest.json.`);
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
