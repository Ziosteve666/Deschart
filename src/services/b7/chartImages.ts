import type { DataMode } from '../b3';
import { requireSupabase } from '../b4/client';

const prefix = 'data:image/png;base64,';
const images = () => requireSupabase().from('b7_chart_images');

export async function saveChartImage(userId: string, ticker: string, image: string, source: DataMode) {
  if (!image.startsWith(prefix + 'iVBORw0KGgo') || image.length > 600_000 + prefix.length) {
    throw new Error('PNG terlalu besar atau grafik belum siap. Perkecil area grafik dan coba lagi.');
  }
  const { error } = await images().upsert({ user_id: userId, ticker, png_base64: image.slice(prefix.length), source_mode: source },
    { onConflict: 'user_id,ticker' });
  if (error?.message === 'Chart image limit reached') throw new Error('Batas 20 foto grafik tercapai. Hapus foto lama melalui Catatan.');
  if (error) throw new Error('Foto grafik belum dapat disimpan. Coba lagi.');
}

export async function loadChartImage(userId: string, ticker: string) {
  const { data, error } = await images().select('png_base64,source_mode,updated_at').eq('user_id', userId).eq('ticker', ticker).maybeSingle();
  if (error) throw new Error('Foto grafik belum dapat dimuat.');
  return data ? { src: prefix + data.png_base64, timestamp: data.updated_at as string, synthetic: data.source_mode === 'fixture' } : null;
}

export async function deleteChartImage(userId: string, ticker: string) {
  const { error } = await images().delete().eq('user_id', userId).eq('ticker', ticker);
  if (error) throw new Error('Foto grafik belum dapat dihapus.');
}
