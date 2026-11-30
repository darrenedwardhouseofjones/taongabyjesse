import React from 'react';

export interface ResponsiveImageDetails {
  src: string;
  webpSrc: string;
  srcSetWebp: string;
  defaultSizes: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
}

// Known dimensions from image-manifest.json for zero-CLS layout stability
const IMAGE_DIMENSION_MAP: Record<string, { width: number; height: number; widths: number[] }> = {
  'jesse_carving_hero_1794557997280': { width: 1376, height: 768, widths: [480, 800, 1200] },
  'artisan_carving_pounamu_1794477801641': { width: 1376, height: 768, widths: [480, 800, 1200] },
  'greenstone_carving_work_1794478051161': { width: 1376, height: 768, widths: [480, 800, 1200] },
  'hero_pounamu_river_1794468029445': { width: 1376, height: 768, widths: [480, 800, 1200] },
  'modern_hero_pounamu_1794472502033': { width: 1376, height: 768, widths: [480, 800, 1200] },
  'custom_carving_workshop_1794468032796': { width: 1200, height: 896, widths: [480, 800] },
  'gallery_inanga_pikorua_1794950532518': { width: 1200, height: 896, widths: [480, 800] },
  'gallery_manaia_paua_1794950533516': { width: 1200, height: 896, widths: [480, 800] },
  'gallery_tangiwai_roimata_1794950532051': { width: 1200, height: 896, widths: [480, 800] },
  'jesse_mizzi_carver_1794468030594': { width: 1200, height: 896, widths: [480, 800] },
  'jesse_mizzi_napier_1794478698674': { width: 1200, height: 896, widths: [480, 800] },
  'jesse_studio_portrait_1794557999104': { width: 1200, height: 896, widths: [480, 800] },
  'product_koru_pounamu_1794468031802': { width: 1200, height: 896, widths: [480, 800] },
  'product_toki_pounamu_1794468031889': { width: 1200, height: 896, widths: [480, 800] },
};

/**
 * Returns responsive WebP srcSet and dimensions for any local asset in src/assets/images/.
 * If the image is remote or external, returns safe fallbacks.
 */
export function getResponsiveImage(
  imagePath: string | undefined | null,
  options?: {
    sizes?: string;
    targetWidths?: number[];
  }
): ResponsiveImageDetails {
  if (!imagePath || typeof imagePath !== 'string') {
    return {
      src: '',
      webpSrc: '',
      srcSetWebp: '',
      defaultSizes: '100vw',
    };
  }

  const cleanPath = imagePath.trim();
  const match = cleanPath.match(/\/src\/assets\/images\/([^/]+)\.(jpe?g|png)$/i);

  if (!match) {
    return {
      src: cleanPath,
      webpSrc: cleanPath.endsWith('.webp') ? cleanPath : '',
      srcSetWebp: '',
      defaultSizes: options?.sizes || '100vw',
    };
  }

  const baseName = match[1];
  const meta = IMAGE_DIMENSION_MAP[baseName];
  const availableWidths = options?.targetWidths || meta?.widths || [480, 800];

  const variants = availableWidths.map(
    (w) => `/src/assets/images/${baseName}-${w}w.webp ${w}w`
  );

  // Append canonical full webp at original width
  if (meta?.width) {
    variants.push(`/src/assets/images/${baseName}.webp ${meta.width}w`);
  } else {
    variants.push(`/src/assets/images/${baseName}.webp`);
  }

  const srcSetWebp = variants.join(', ');
  const webpSrc = `/src/assets/images/${baseName}.webp`;

  return {
    src: cleanPath,
    webpSrc,
    srcSetWebp,
    defaultSizes: options?.sizes || '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 800px',
    width: meta?.width,
    height: meta?.height,
    aspectRatio: meta ? Number((meta.width / meta.height).toFixed(4)) : undefined,
  };
}

export interface ResponsiveImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet'> {
  src: string;
  sizes?: string;
  priority?: boolean;
}

/**
 * High-performance Responsive Image component supporting WebP <source> and responsive srcset
 */
export const ResponsiveImage: React.FC<ResponsiveImageProps> = ({
  src,
  alt = '',
  sizes,
  priority = false,
  className = '',
  ...rest
}) => {
  const details = getResponsiveImage(src, { sizes });

  return (
    <picture>
      {details.srcSetWebp && (
        <source
          type="image/webp"
          srcSet={details.srcSetWebp}
          sizes={sizes || details.defaultSizes}
        />
      )}
      <img
        src={details.src}
        alt={alt}
        width={details.width || rest.width}
        height={details.height || rest.height}
        loading={priority ? 'eager' : (rest.loading || 'lazy')}
        decoding={priority ? 'sync' : (rest.decoding || 'async')}
        fetchPriority={priority ? 'high' : rest.fetchPriority}
        className={className}
        {...rest}
      />
    </picture>
  );
};
