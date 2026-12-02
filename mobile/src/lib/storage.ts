import { Platform } from 'react-native';

// Dynamic optional SecureStore wrapper with web localStorage & memory fallback
const memoryStore = new Map<string, string>();

async function getSecureStore() {
  if (Platform.OS === 'web') return null;
  try {
    return await import('expo-secure-store');
  } catch {
    return null;
  }
}

export async function setItem(key: string, value: string): Promise<void> {
  memoryStore.set(key, value);
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
    return;
  }
  const secure = await getSecureStore();
  if (secure) {
    await secure.setItemAsync(key, value);
  }
}

export async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key) ?? memoryStore.get(key) ?? null;
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }
  const secure = await getSecureStore();
  if (secure) {
    const val = await secure.getItemAsync(key);
    if (val !== null) memoryStore.set(key, val);
    return val;
  }
  return memoryStore.get(key) ?? null;
}

export async function deleteItem(key: string): Promise<void> {
  memoryStore.delete(key);
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    return;
  }
  const secure = await getSecureStore();
  if (secure) {
    await secure.deleteItemAsync(key);
  }
}
