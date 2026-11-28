import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 20 MB

/**
 * Pick documents cross-platform with copyToCacheDirectory always enabled
 * to prevent Android scoped storage content:// read permission errors.
 */
export async function pickDocuments(options?: {
  multiple?: boolean;
  type?: string | string[];
}): Promise<DocumentPicker.DocumentPickerAsset[]> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: options?.multiple ?? false,
    copyToCacheDirectory: true,
    type: options?.type ?? '*/*',
  });

  if (result.canceled || !result.assets) {
    return [];
  }
  return result.assets;
}

/**
 * Converts a base64 string to a Uint8Array.
 */
function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  // Fallback Base64 table decoder
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let bufferLength = base64.length * 0.75;
  if (base64[base64.length - 1] === '=') {
    bufferLength--;
    if (base64[base64.length - 2] === '=') {
      bufferLength--;
    }
  }

  const bytes = new Uint8Array(bufferLength);
  let p = 0;
  for (let i = 0; i < base64.length; i += 4) {
    const encoded1 = chars.indexOf(base64[i]);
    const encoded2 = chars.indexOf(base64[i + 1]);
    const encoded3 = chars.indexOf(base64[i + 2]);
    const encoded4 = chars.indexOf(base64[i + 3]);

    bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
    if (encoded3 !== 64 && encoded3 !== -1) {
      bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);
    }
    if (encoded4 !== 64 && encoded4 !== -1) {
      bytes[p++] = ((encoded3 & 3) << 6) | encoded4;
    }
  }
  return bytes;
}

/**
 * Safely extracts raw byte buffer (ArrayBuffer or Uint8Array) from a DocumentPickerAsset
 * across Web, iOS, and Android without encountering Missing Read Permission / FileSystemFile.bytes errors.
 */
export async function readAssetBytes(asset: DocumentPicker.DocumentPickerAsset): Promise<{
  data: ArrayBuffer | Uint8Array;
  byteLength: number;
  mimeType: string;
  safeName: string;
}> {
  const mimeType = asset.mimeType || 'application/octet-stream';
  const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'file';

  // 1. Web environment
  if (Platform.OS === 'web') {
    if (asset.file) {
      const buffer = await asset.file.arrayBuffer();
      return { data: buffer, byteLength: buffer.byteLength, mimeType, safeName };
    }
    if (asset.uri) {
      const response = await fetch(asset.uri);
      const buffer = await response.arrayBuffer();
      return { data: buffer, byteLength: buffer.byteLength, mimeType, safeName };
    }
    throw new Error('Unable to read file on web: asset is empty.');
  }

  // 2. Native (iOS / Android)
  let readableUri = asset.uri;

  // On Android, if URI is content:// or external, copy into cacheDirectory first
  if (FileSystem.cacheDirectory) {
    const cacheDestination = `${FileSystem.cacheDirectory}${Date.now()}-${safeName}`;
    try {
      await FileSystem.copyAsync({
        from: asset.uri,
        to: cacheDestination,
      });
      readableUri = cacheDestination;
    } catch {
      // If copy fails (e.g. already in cache), continue with asset.uri
      readableUri = asset.uri;
    }
  }

  // Try fetch(readableUri) first
  try {
    const res = await fetch(readableUri);
    if (res.ok) {
      const buffer = await res.arrayBuffer();
      if (buffer.byteLength > 0) {
        return { data: buffer, byteLength: buffer.byteLength, mimeType, safeName };
      }
    }
  } catch {
    // Fetch failed on native local URI, fall through to Base64 read
  }

  // Fallback to FileSystem.readAsStringAsync Base64 read
  const base64 = await FileSystem.readAsStringAsync(readableUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const bytes = base64ToUint8Array(base64);
  return {
    data: bytes,
    byteLength: bytes.byteLength,
    mimeType,
    safeName,
  };
}

/**
 * Format bytes into human-readable format.
 */
export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const size = (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1);
  return `${size} ${units[i]}`;
}
