const STORAGE_SCHEMA_VERSION = 1;

export interface StorageEnvelope<T> {
  version: number;
  data: T;
  updatedAt: string;
}

export interface SafeReadResult<T> {
  value: T;
  corrupted: boolean;
  error: string | null;
}

export function safeReadStorage<T>(key: string, fallback: T): SafeReadResult<T> {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return { value: fallback, corrupted: false, error: null };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'version' in parsed &&
      'data' in parsed
    ) {
      const envelope = parsed as StorageEnvelope<T>;
      if (envelope.version !== STORAGE_SCHEMA_VERSION) {
        return { value: fallback, corrupted: false, error: null };
      }
      return { value: envelope.data, corrupted: false, error: null };
    }
    return {
      value: fallback,
      corrupted: true,
      error: 'Format data lokal tidak dikenali; menggunakan nilai bawaan.',
    };
  } catch {
    return {
      value: fallback,
      corrupted: true,
      error: 'Data penyimpanan lokal rusak dan telah dipulihkan ke nilai bawaan.',
    };
  }
}

export function safeWriteStorage<T>(
  key: string,
  data: T
): { ok: boolean; error: string | null } {
  try {
    const envelope: StorageEnvelope<T> = {
      version: STORAGE_SCHEMA_VERSION,
      data,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(envelope));
    return { ok: true, error: null };
  } catch {
    return {
      ok: false,
      error: 'Gagal menyimpan ke penyimpanan lokal browser (kuota atau izin dibatasi).',
    };
  }
}

export function safeRemoveStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors gracefully
  }
}

export function clearResearchLocalData(): void {
  try {
    const preserveKeys = new Set([
      'deschart_v3_auth_session',
      'deschart_v3_membership_store',
    ]);
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('deschart_v3_') && !preserveKeys.has(k)) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => window.localStorage.removeItem(k));
    window.sessionStorage.removeItem('deschart_v3_active_scan');
  } catch {
    // Ignore errors cleanly
  }
}

export function clearAllDeschartLocalData(): void {
  clearResearchLocalData();
}
