export const MAX_RECEIPT_DIMENSION = 800;
export const MAX_RECEIPT_BYTES = 150 * 1024; // 150 KB (153.600 bytes)
export const MAX_RECEIPT_DATA_URL_LENGTH = 220_000;
export const MAX_RECEIPT_INPUT_BYTES = 25 * 1024 * 1024; // 25 MB pre-decode cap
export const RECEIPT_QUALITY_STEPS = [0.82, 0.7, 0.58, 0.45] as const;
const IMAGE_DECODE_TIMEOUT_MS = 15_000;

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
      let settled = false;
      const finish = (cb: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        element.onload = null;
        element.onerror = null;
        element.onabort = null;
        cb();
      };
      const timer = setTimeout(() => {
        finish(() => {
          element.src = '';
          reject(new Error('La imagen tardó demasiado en procesarse. Probá con otra foto.'));
        });
      }, IMAGE_DECODE_TIMEOUT_MS);

      element.onload = () => finish(() => resolve(element));
      element.onerror = () =>
        finish(() =>
          reject(new Error('No se pudo leer la imagen seleccionada. Verificá el formato del archivo.'))
        );
      element.onabort = () =>
        finish(() =>
          reject(new Error('Se canceló la lectura de la imagen. Intentá de nuevo.'))
        );
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        img.src = '';
        URL.revokeObjectURL(objectUrl);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

let cachedSupportedMimeType: ReceiptMimeType | null = null;

function resolveSupportedMimeType(): ReceiptMimeType {
  if (cachedSupportedMimeType) return cachedSupportedMimeType;
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = 1;
  probeCanvas.height = 1;
  try {
    const probe = probeCanvas.toDataURL('image/webp', 0.8);
    cachedSupportedMimeType = probe.startsWith('data:image/webp')
      ? 'image/webp'
      : 'image/jpeg';
  } catch {
    cachedSupportedMimeType = 'image/jpeg';
  } finally {
    probeCanvas.width = 0;
    probeCanvas.height = 0;
  }
  return cachedSupportedMimeType;
}

/**
 * Redimensiona una imagen de ticket a un máximo de 800px en su lado mayor
 * y comprime iterativamente en WebP (fallback JPEG) hasta quedar por debajo de 150 KB.
 */
export async function compressReceiptImage(file: File): Promise<CompressedReceipt> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('El archivo seleccionado no es una imagen válida.');
  }

  if (file.size > MAX_RECEIPT_INPUT_BYTES) {
    throw new Error('La foto seleccionada es demasiado pesada. Probá con una imagen más liviana.');
  }

  if (typeof document === 'undefined') {
    throw new Error('La compresión de tickets solo está disponible en el navegador.');
  }

  const decoded = await decodeImageFile(file);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const { width, height } = computeScaledDimensions(
      decoded.width,
      decoded.height,
      MAX_RECEIPT_DIMENSION
    );

    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto gráfico para comprimir el ticket.');
    }

    const mimeType = resolveSupportedMimeType();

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
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
