import { createClient, processLock } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { Database } from './database.types';

export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !publicKey) {
  throw new Error('CampusPulse requires EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.');
}

const nativeStorage = {
  async getItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.parts`));
    if (!count) return SecureStore.getItemAsync(key);
    const parts = await Promise.all(
      Array.from({ length: count }, (_, index) => SecureStore.getItemAsync(`${key}.part.${index}`)),
    );
    return parts.every((part) => part !== null) ? parts.join('') : null;
  },
  async setItem(key: string, value: string) {
    // JSON escapes keep every SecureStore entry within the native byte limit.
    const safe = value.replace(/[^\x00-\x7F]/g, (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
    const parts = safe.match(/[\s\S]{1,1500}/g) ?? [''];
    const previousCount = Number(await SecureStore.getItemAsync(`${key}.parts`));
    await Promise.all(parts.map((part, index) => SecureStore.setItemAsync(`${key}.part.${index}`, part)));
    await SecureStore.setItemAsync(`${key}.parts`, String(parts.length));
    for (let index = parts.length; index < previousCount; index += 1) {
      await SecureStore.deleteItemAsync(`${key}.part.${index}`);
    }
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.parts`));
    await SecureStore.deleteItemAsync(`${key}.parts`);
    await Promise.all([
      SecureStore.deleteItemAsync(key),
      ...Array.from({ length: count }, (_, index) => SecureStore.deleteItemAsync(`${key}.part.${index}`)),
    ]);
  },
};

export const supabase = createClient<Database>(supabaseUrl, publicKey, {
  auth: {
    ...(Platform.OS === 'web' ? {} : { storage: nativeStorage, lock: processLock }),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});
