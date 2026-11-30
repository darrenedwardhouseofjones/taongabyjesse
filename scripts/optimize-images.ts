import { runImageOptimizerCli } from '../src/utils/imageOptimizer.ts';

export {
  DEFAULT_QUALITY,
  DEFAULT_WIDTHS,
  optimizeAllImages,
  parseCliArgs,
  runImageOptimizerCli,
} from '../src/utils/imageOptimizer.ts';
export type {
  ImageEntry,
  ImageManifest,
  ImageOptimizerOptions,
  ImageVariant,
  OptimizationResult,
} from '../src/utils/imageOptimizer.ts';

runImageOptimizerCli().catch((err) => {
  console.error('Fatal error during image optimization:', err);
  process.exit(1);
});
