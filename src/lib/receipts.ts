export const MAX_RECEIPT_DIMENSION = 800;
export const MAX_RECEIPT_BYTES = 150 * 1024; // 150 KB (153.600 bytes)
export const MAX_RECEIPT_DATA_URL_LENGTH = 220_000;
export const RECEIPT_QUALITY_STEPS = [0.82, 0.7, 0.58, 0.45] as const;

export type ReceiptMimeType = 'image/webp' | 'image/jpeg';

export interface CompressedReceipt {
  dataUrl: string;
  sizeBytes: number;
  mimeType: ReceiptMimeType;
  width: number;
  height: number;
}

/**
 * Calcula dimensiones proporcionales limitando el lado mayor a `maxDimension`.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_RECEIPT_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Las dimensiones de la imagen deben ser positivas.');
  }
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    throw new RangeError('La dimensión máxima debe ser positiva.');
  }

  const longestSide = Math.max(width, height);
  if (longestSide <= maxDimension) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }

  const scale = maxDimension / longestSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Estima el tamaño exacto en bytes binarios a partir de un data URL base64.
 */
export function estimateDataUrlSizeBytes(dataUrl: string): number {
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) {
    return 0;
  }
  const base64 = dataUrl.slice(commaIndex + 1);
  if (base64.length === 0) {
    return 0;
  }
  let padding = 0;
  if (base64.endsWith('==')) {
    padding = 2;
  } else if (base64.endsWith('=')) {
    padding = 1;
  }
  return Math.floor((base64.length * 3) / 4) - padding;
}

interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback a HTMLImageElement si el navegador falla con createImageBitmap
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error('No se pudo leer la imagen seleccionada. Verificá el formato del archivo.'));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function resolveSupportedMimeType(canvas: HTMLCanvasElement): ReceiptMimeType {
  const probe = canvas.toDataURL('image/webp', 0.8);
  return probe.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
}

/**
 * Redimensiona una imagen de ticket a un máximo de 800px en su lado mayor
 * y comprime iterativamente en WebP (fallback JPEG) hasta quedar por debajo de 150 KB.
 */
export async function compressReceiptImage(file: File): Promise<CompressedReceipt> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('El archivo seleccionado no es una imagen válida.');
  }

  if (typeof document === 'undefined') {
    throw new Error('La compresión de tickets solo está disponible en el navegador.');
  }

  const decoded = await decodeImageFile(file);
  try {
    const { width, height } = computeScaledDimensions(
      decoded.width,
      decoded.height,
      MAX_RECEIPT_DIMENSION
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto gráfico para comprimir el ticket.');
    }

    const mimeType = resolveSupportedMimeType(canvas);

    // Relleno blanco para evitar fondos negros si se convierte un PNG con transparencia a JPEG
    if (mimeType === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(decoded.source, 0, 0, width, height);

    for (const quality of RECEIPT_QUALITY_STEPS) {
      const dataUrl = canvas.toDataURL(mimeType, quality);
      const sizeBytes = estimateDataUrlSizeBytes(dataUrl);
      if (sizeBytes > 0 && sizeBytes <= MAX_RECEIPT_BYTES && dataUrl.length <= MAX_RECEIPT_DATA_URL_LENGTH) {
        return {
          dataUrl,
          sizeBytes,
          mimeType,
          width,
          height,
        };
      }
    }

    throw new Error(
      'La imagen del ticket supera el límite de 150 KB incluso tras comprimirla. Probá recortando la foto o usando una imagen más liviana.'
    );
  } finally {
    decoded.cleanup();
  }
}
