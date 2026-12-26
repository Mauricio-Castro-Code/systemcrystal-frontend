export type NoteSortKey =
  | 'id-desc'
  | 'id-asc'
  | 'delivery-asc'
  | 'delivery-desc';

export interface NoteSortOption {
  key: NoteSortKey;
  label: string;
}

export const NOTE_SORT_OPTIONS: NoteSortOption[] = [
  { key: 'id-desc', label: 'Folio más reciente' },
  { key: 'id-asc', label: 'Folio más antiguo' },
  { key: 'delivery-asc', label: 'Entrega más próxima' },
  { key: 'delivery-desc', label: 'Entrega más lejana' },
];
