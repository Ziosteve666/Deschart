import { DEFAULT_USER_PREFERENCES } from '../demo/seedData';
import { legacyResearchEntries } from '../demo/demoServices';
import type { DrawingAnchorPoint, SavedChartDrawing, StockNote, UserPreferences, WatchlistEntry } from '../../types/domain';
import { requireSupabase } from './client';

function research() {
  return requireSupabase().from('b4_research');
}

function failure(error: { code?: string; message?: string } | null) {
  if (!error) return;
  if (error.code === '23514' && error.message === 'Research limit reached') {
    throw new Error('Batas penyimpanan akun tercapai. Hapus beberapa entri atau periksa data lama.');
  }
  throw new Error('Penyimpanan akun belum dapat diakses. Coba lagi sebentar.');
}

async function read(userId: string, kind: string, ticker = '') {
  const { data, error } = await research().select('payload,updated_at')
    .eq('user_id', userId).eq('kind', kind).eq('ticker', ticker).maybeSingle();
  failure(error);
  return data;
}

async function write(userId: string, kind: string, ticker: string, payload: unknown) {
  const result = await research().upsert({
    user_id: userId, kind, ticker, payload, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,kind,ticker' }).select('updated_at').single();
  failure(result.error);
  return result.data!.updated_at as string;
}

export async function getWatchlist(userId: string): Promise<WatchlistEntry[]> {
  const { data, error } = await research().select('ticker,updated_at')
    .eq('user_id', userId).eq('kind', 'watchlist').order('updated_at', { ascending: false });
  failure(error);
  return (data ?? []).map((row) => ({ ticker: row.ticker, addedAt: row.updated_at }));
}

export async function setWatchlistItem(userId: string, ticker: string, add: boolean) {
  const result = add
    ? await research().upsert({ user_id: userId, kind: 'watchlist', ticker, payload: {} },
      { onConflict: 'user_id,kind,ticker', ignoreDuplicates: true })
    : await research().delete().eq('user_id', userId).eq('kind', 'watchlist').eq('ticker', ticker);
  failure(result.error);
}

export async function getPreferences(userId: string): Promise<UserPreferences> {
  const row = await read(userId, 'preferences');
  return row ? { ...DEFAULT_USER_PREFERENCES, ...row.payload, updatedAt: row.updated_at } : DEFAULT_USER_PREFERENCES;
}

export async function patchPreferences(userId: string, patch: Partial<UserPreferences>): Promise<UserPreferences> {
  const { updatedAt: _timestamp, ...settings } = patch;
  const { data, error } = await requireSupabase().rpc('b4_patch_preferences', { account: userId, patch: settings });
  failure(error);
  return { ...DEFAULT_USER_PREFERENCES, ...data };
}

export async function getNote(userId: string, ticker: string): Promise<StockNote | null> {
  const row = await read(userId, 'note', ticker);
  return row ? { ticker, content: row.payload, updatedAt: row.updated_at } : null;
}

export async function saveNote(userId: string, ticker: string, content: string): Promise<StockNote> {
  return { ticker, content, updatedAt: await write(userId, 'note', ticker, content) };
}

function safeDrawings(value: unknown, ticker: string): SavedChartDrawing[] {
  if (!Array.isArray(value)) return [];
  return value.filter((drawing): drawing is SavedChartDrawing => {
    if (drawing?.ticker !== ticker || typeof drawing.id !== 'string' || drawing.id.length > 100 ||
        typeof drawing.label !== 'string' || drawing.label.length > 500 ||
        typeof drawing.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(drawing.color)) return false;
    const expected = drawing.toolType === 'horizontalStraightLine' ? 1
      : ['segment', 'priceZoneRect'].includes(drawing.toolType) ? 2 : 0;
    return expected > 0 && Array.isArray(drawing.points) && drawing.points.length === expected &&
      drawing.points.every((point: DrawingAnchorPoint) => point && Number.isFinite(point.timestamp) && Number.isFinite(point.value));
  }).map((drawing) => ({
    ...drawing,
    points: drawing.points.map(({ timestamp, value }) => ({ timestamp, value })),
  }));
}

export async function getDrawings(userId: string, ticker: string) {
  const row = await read(userId, 'drawing', ticker);
  return safeDrawings(row?.payload, ticker);
}

export async function saveDrawings(userId: string, ticker: string, drawings: SavedChartDrawing[]) {
  const safe = safeDrawings(drawings, ticker);
  if (safe.length !== drawings.length) throw new Error('Ada gambar dengan titik atau label yang belum valid.');
  await write(userId, 'drawing', ticker, safe);
}

export async function importLegacyResearch(userId: string) {
  const entries = legacyResearchEntries().map(({ kind, ticker, payload }) => ({
    user_id: userId, kind, ticker, payload: kind === 'drawing' ? safeDrawings(payload, ticker) : payload,
  })).filter((row) =>
    (row.kind === 'preferences' || /^[A-Z0-9]{2,6}$/.test(row.ticker)) &&
    (row.kind !== 'drawing' || (Array.isArray(row.payload) && row.payload.length > 0))
  );
  if (!entries.length) return { found: 0, inserted: 0 };
  const { data, error } = await research().upsert(entries, {
    onConflict: 'user_id,kind,ticker', ignoreDuplicates: true,
  }).select('kind');
  failure(error);
  return { found: entries.length, inserted: data?.length ?? 0 };
}
