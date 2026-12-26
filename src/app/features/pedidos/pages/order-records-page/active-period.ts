import { OrderRecord } from '../../models/order-record.model';

export const periods = [
  { key: 'soon', label: 'Próximos 3 días' },
  { key: 'later', label: 'Más adelante' },
  { key: 'review', label: 'Por revisar' },
] as const;
export type Period = (typeof periods)[number]['key'];

const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' });

export function currentWindow(now = new Date()) {
  const today = localDate.format(now);
  const end = new Date(today + 'T12:00:00Z');
  end.setUTCDate(end.getUTCDate() + 2);
  return { today, end: end.toISOString().slice(0, 10) };
}

export function serviceDate(record: OrderRecord) {
  const schedule = record.quotation.schedule;
  return record.operationalStatus === 'ENTREGADO' ? schedule.collectionDate : schedule.deliveryDate;
}

export function periodOf(record: OrderRecord, window: ReturnType<typeof currentWindow>): Period {
  const date = serviceDate(record);
  if (record.isCancelled || record.officeClosed || !date || date < window.today) return 'review';
  return date <= window.end ? 'soon' : 'later';
}
