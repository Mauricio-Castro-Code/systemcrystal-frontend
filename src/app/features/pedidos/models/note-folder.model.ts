export type NoteFolderKey =
  | 'all'
  | 'programada'
  | 'entregado'
  | 'por-recoger'
  | 'cliente-entrega'
  | 'recogido'
  | 'por-cobrar'
  | 'pagado';

export interface NoteFolderOption {
  key: NoteFolderKey;
  label: string;
}

export const NOTE_FOLDER_OPTIONS = [
  { key: 'programada', label: 'Programadas' },
  { key: 'por-recoger', label: 'En ruta' },
  { key: 'entregado', label: 'Entregados' },
  { key: 'cliente-entrega', label: 'Cliente entrega' },
  { key: 'por-cobrar', label: 'Por cobrar' },
] as const satisfies readonly NoteFolderOption[];

export type ActiveFolderKey = (typeof NOTE_FOLDER_OPTIONS)[number]['key'];

export const NOTE_ARCHIVE_FOLDER_OPTIONS: NoteFolderOption[] = [
  { key: 'all', label: 'Todas' },
  { key: 'por-cobrar', label: 'Por cobrar' },
  { key: 'pagado', label: 'Pagado' },
];
