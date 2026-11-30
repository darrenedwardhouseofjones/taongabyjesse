import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

export interface ImageOptimizerOptions {
  widths: number[];
  quality: number;
  force: boolean;
  dryRun: boolean;
  verbose: boolean;
  imagesDir?: string;
  publicDir?: string;
}

export interface ImageVariant {
  width: number;
  height: number;
  filename: string;
  url: string;
  sizeBytes: number;
  sizeKb: number;
}

export interface ImageEntry {
  originalFilename: string;
  originalPath: string;
  originalWidth: number;
  originalHeight: number;
  aspectRatio: number;
  originalSizeBytes: number;
  webpFilename: string;
  webpUrl: string;
  webpSizeBytes: number;
  savingsPercent: number;
  variants: ImageVariant[];
}

export type ImageManifest = Record<string, ImageEntry>;

export interface OptimizationResult {
  processed: number;
  skipped: number;
  variantsCount: number;
  totalSavedBytes: number;
  manifest: ImageManifest;
}

export const DEFAULT_WIDTHS = [480, 800, 1200];
export const DEFAULT_QUALITY = 82;

const DEFAULT_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');
const DEFAULT_PUBLIC_DIR = path.resolve(process.cwd(), 'public');

export function parseCliArgs(argv: string[]): ImageOptimizerOptions {
  let widths = [...DEFAULT_WIDTHS];
  let quality = DEFAULT_QUALITY;
  let force = false;
  let dryRun = false;
  let verbose = true;

  for (const arg of argv) {
    if (arg.startsWith('--widths=')) {
      const parsed = arg
        .slice('--widths='.length)
        .split(',')
        .map((w) => parseInt(w.trim(), 10))
        .filter((w) => Number.isFinite(w) && w > 0);
      if (parsed.length > 0) {
        widths = parsed;
      }
    } else if (arg.startsWith('--quality=')) {
      const q = parseInt(arg.slice('--quality='.length), 10);
      if (Number.isFinite(q) && q >= 10 && q <= 100) {
        quality = q;
      }
    } else if (arg === '--force' || arg === '-f') {
      force = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--quiet' || arg === '-q') {
      verbose = false;
    } else if (arg === '--verbose' || arg === '-v') {
      verbose = true;
    }
  }

  widths = Array.from(new Set(widths)).sort((a, b) => a - b);
  return { widths, quality, force, dryRun, verbose };
}

function isTargetUpToDate(sourceMtimeMs: number, targetPath: string): boolean {
  if (!fs.existsSync(targetPath)) return false;
  const targetStat = fs.statSync(targetPath);
  return targetStat.size > 0 && targetStat.mtimeMs >= sourceMtimeMs;
}

export async function optimizeAllImages(
  options: Partial<ImageOptimizerOptions> = {}
): Promise<OptimizationResult> {
  const opts: ImageOptimizerOptions = {
    widths: options.widths && options.widths.length > 0 ? options.widths : [...DEFAULT_WIDTHS],
    quality: options.quality ?? DEFAULT_QUALITY,
    force: options.force ?? false,
    dryRun: options.dryRun ?? false,
    verbose: options.verbose ?? true,
    imagesDir: options.imagesDir ?? DEFAULT_IMAGES_DIR,
    publicDir: options.publicDir ?? DEFAULT_PUBLIC_DIR,
  };

  const imagesDir = opts.imagesDir!;
  const publicDir = opts.publicDir!;
  const manifestPath = path.resolve(imagesDir, 'image-manifest.json');

  if (!fs.existsSync(imagesDir)) {
    throw new Error(`Images directory does not exist: ${imagesDir}`);
  }

  const allFiles = fs.readdirSync(imagesDir).sort();
  // Target only source raster images; ignore generated .webp and responsive -*w variants
  const sourceFiles = allFiles.filter((file) => {
    const ext = path.extname(file).toLowerCase();
    const isRaster = ext === '.jpg' || ext === '.jpeg' || ext === '.png';
    const isResponsiveVariant = /-\d+w\.(jpe?g|png)$/i.test(file);
    return isRaster && !isResponsiveVariant;
  });

  const manifest: ImageManifest = {};
  let totalOriginalBytes = 0;
  let totalWebpBytes = 0;
  let variantsCount = 0;
  let processed = 0;
  let skipped = 0;

  if (opts.verbose) {
    console.log(`\n======================================================`);
    console.log(`  Taonga by Jesse — WebP & Responsive Image Optimizer`);
    console.log(`======================================================`);
    console.log(`Target Directory:   ${imagesDir}`);
    console.log(`Source Images:      ${sourceFiles.length} file(s)`);
    console.log(`Responsive Widths:  ${opts.widths.map((w) => `${w}w`).join(', ')}`);
    console.log(`WebP Quality:       ${opts.quality}%`);
    console.log(
      `Mode:               ${opts.dryRun ? 'DRY-RUN (no files written)' : opts.force ? 'LIVE (force rebuild)' : 'LIVE (incremental)'}`
    );
    console.log(`------------------------------------------------------\n`);
  }

  for (const filename of sourceFiles) {
    const filePath = path.join(imagesDir, filename);
    const originalStat = fs.statSync(filePath);
    const originalSizeBytes = originalStat.size;
    totalOriginalBytes += originalSizeBytes;

    const baseName = path.basename(filename, path.extname(filename));
    const webpFilename = `${baseName}.webp`;
    const webpFilePath = path.join(imagesDir, webpFilename);

    const metadata = await sharp(filePath).metadata();
    const origWidth = metadata.width || 1200;
    const origHeight = metadata.height || 800;
    const aspectRatio = Number((origWidth / origHeight).toFixed(4));

    let imageWasUpdated = false;

    // 1. Canonical full-resolution WebP
    let webpSizeBytes = 0;
    if (!opts.dryRun) {
      if (!opts.force && isTargetUpToDate(originalStat.mtimeMs, webpFilePath)) {
        webpSizeBytes = fs.statSync(webpFilePath).size;
      } else {
        const fullWebpBuffer = await sharp(filePath)
          .rotate()
          .webp({ quality: opts.quality, effort: 6 })
          .toBuffer();

        fs.writeFileSync(webpFilePath, fullWebpBuffer);
        webpSizeBytes = fullWebpBuffer.length;
        imageWasUpdated = true;
      }
    } else {
      webpSizeBytes = fs.existsSync(webpFilePath)
        ? fs.statSync(webpFilePath).size
        : Math.round(originalSizeBytes * 0.4);
    }
    totalWebpBytes += webpSizeBytes;

    // 2. Responsive sizing variants (e.g. 480w, 800w, 1200w) without upscaling
    const variants: ImageVariant[] = [];
    for (const targetWidth of opts.widths) {
      if (targetWidth > origWidth * 1.05) {
        continue;
      }

      const targetHeight = Math.round(targetWidth / aspectRatio);
      const variantFilename = `${baseName}-${targetWidth}w.webp`;
      const variantFilePath = path.join(imagesDir, variantFilename);

      let variantSizeBytes = 0;
      if (!opts.dryRun) {
        if (!opts.force && isTargetUpToDate(originalStat.mtimeMs, variantFilePath)) {
          variantSizeBytes = fs.statSync(variantFilePath).size;
        } else {
          const variantBuffer = await sharp(filePath)
            .rotate()
            .resize({
              width: targetWidth,
              height: targetHeight,
              fit: 'cover',
              withoutEnlargement: true,
            })
            .webp({ quality: opts.quality, effort: 6 })
            .toBuffer();

          fs.writeFileSync(variantFilePath, variantBuffer);
          variantSizeBytes = variantBuffer.length;
          imageWasUpdated = true;
        }
      } else {
        variantSizeBytes = fs.existsSync(variantFilePath)
          ? fs.statSync(variantFilePath).size
          : Math.round(webpSizeBytes * (targetWidth / origWidth));
      }

      variantsCount++;
      variants.push({
        width: targetWidth,
        height: targetHeight,
        filename: variantFilename,
        url: `/src/assets/images/${variantFilename}`,
        sizeBytes: variantSizeBytes,
        sizeKb: Number((variantSizeBytes / 1024).toFixed(1)),
      });
    }

    if (imageWasUpdated || opts.dryRun) {
      processed++;
    } else {
      skipped++;
    }

    const savingsPercent =
      originalSizeBytes > 0
        ? Number((((originalSizeBytes - webpSizeBytes) / originalSizeBytes) * 100).toFixed(1))
        : 0;

    manifest[filename] = {
      originalFilename: filename,
      originalPath: `/src/assets/images/${filename}`,
      originalWidth: origWidth,
      originalHeight: origHeight,
      aspectRatio,
      originalSizeBytes,
      webpFilename,
      webpUrl: `/src/assets/images/${webpFilename}`,
      webpSizeBytes,
      savingsPercent,
      variants,
    };

    if (opts.verbose) {
      const origKb = (originalSizeBytes / 1024).toFixed(1);
      const webpKb = (webpSizeBytes / 1024).toFixed(1);
      const statusTag = !opts.dryRun && !imageWasUpdated ? 'cached' : 'optimized';
      const variantSummary = variants.map((v) => `${v.width}w (${v.sizeKb}KB)`).join(', ');
      console.log(
        `✓ ${filename.padEnd(42)} [${origWidth}x${origHeight}] ${origKb}KB -> ${webpKb}KB WebP (-${savingsPercent}%) [${statusTag}]`
      );
      if (variantSummary) {
        console.log(`   └─ Responsive variants: ${variantSummary}`);
      }
    }
  }

  // Also optimize public/logo.png -> logo.webp + logo-180w.webp
  const logoPath = path.join(publicDir, 'logo.png');
  if (fs.existsSync(logoPath)) {
    const logoStat = fs.statSync(logoPath);
    const logoMeta = await sharp(logoPath).metadata();
    const logoW = logoMeta.width || 360;
    const logoH = logoMeta.height || 360;
    const logoWebpPath = path.join(publicDir, 'logo.webp');
    const logo180Path = path.join(publicDir, 'logo-180w.webp');

    let logoUpdated = false;
    if (!opts.dryRun) {
      if (opts.force || !isTargetUpToDate(logoStat.mtimeMs, logoWebpPath)) {
        await sharp(logoPath).webp({ quality: 88, effort: 6 }).toFile(logoWebpPath);
        logoUpdated = true;
      }
      if (opts.force || !isTargetUpToDate(logoStat.mtimeMs, logo180Path)) {
        await sharp(logoPath)
          .resize({ width: 180, withoutEnlargement: true })
          .webp({ quality: 88, effort: 6 })
          .toFile(logo180Path);
        logoUpdated = true;
      }
    }
    if (opts.verbose) {
      console.log(
        `✓ public/logo.png                              [${logoW}x${logoH}] -> public/logo.webp & logo-180w.webp [${!opts.dryRun && !logoUpdated ? 'cached' : 'optimized'}]`
      );
    }
  }

  // Write manifest file to src/assets/images/image-manifest.json
  if (!opts.dryRun) {
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
  }

  const totalSavedBytes = totalOriginalBytes - totalWebpBytes;
  if (opts.verbose) {
    const totalOrigMb = (totalOriginalBytes / (1024 * 1024)).toFixed(2);
    const totalWebpMb = (totalWebpBytes / (1024 * 1024)).toFixed(2);
    const totalSavedMb = (totalSavedBytes / (1024 * 1024)).toFixed(2);
    const overallSavingsPct =
      totalOriginalBytes > 0
        ? (((totalOriginalBytes - totalWebpBytes) / totalOriginalBytes) * 100).toFixed(1)
        : '0.0';

    console.log(`\n------------------------------------------------------`);
    console.log(`Summary:`);
    console.log(`  Source Images Checked:   ${sourceFiles.length} (${processed} encoded, ${skipped} cached)`);
    console.log(`  Responsive Variants:     ${variantsCount}`);
    console.log(`  Original Size:           ${totalOrigMb} MB`);
    console.log(`  Optimized WebP Size:     ${totalWebpMb} MB`);
    console.log(`  Total Bandwidth Saved:   ${totalSavedMb} MB (${overallSavingsPct}% reduction)`);
    console.log(`  Manifest Saved:          ${manifestPath}`);
    console.log(`======================================================\n`);
  }

  return {
    processed,
    skipped,
    variantsCount,
    totalSavedBytes,
    manifest,
  };
}

export async function runImageOptimizerCli(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseCliArgs(argv);
  await optimizeAllImages(options);
}

const entryArg = process.argv[1];
if (entryArg && import.meta.url === pathToFileURL(path.resolve(entryArg)).href) {
  runImageOptimizerCli().catch((err) => {
    console.error('Fatal error during image optimization:', err);
    process.exit(1);
  });
}
