import type { Task } from '../../features/logistics/logistics.service';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export interface DriverNote {
  orderId: string;
  clientName: string;
  neighborhood: string;
  revision: string;
  signed: boolean;
  deliveryDate?: string | null;
  delivered?: boolean;
  pickup?: Task;
}

export type Stroke = [number, number][];

@Injectable({ providedIn: 'root' })
export class DriverNotesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = API_BASE_URL + '/driver/notes/';

  private get headers() {
    return { Authorization: 'Token ' + this.auth.getAccessToken() };
  }

  list() {
    type Row = Omit<DriverNote, 'pickup'> & Partial<Task> & { pickup?: boolean };
    return firstValueFrom(
      this.http.get<Row[]>(this.base, {
        params: { services: 1 },
        headers: this.headers,
        timeout: 15_000,
      }),
    ).then((rows) =>
      rows.map(({ pickup, ...note }): DriverNote =>
        pickup ? { ...note, pickup: note as Task } : note,
      ),
    );
  }

  pdf(note: DriverNote) {
    return firstValueFrom(
      this.http.get(this.base + encodeURIComponent(note.orderId) + '/pdf/', {
        headers: this.headers,
        params: { revision: note.revision },
        responseType: 'blob',
      }),
    );
  }

  sign(note: DriverNote, name: string, strokes: Stroke[]) {
    return firstValueFrom(
      this.http.post(
        this.base + encodeURIComponent(note.orderId) + '/signature/',
        { name, strokes, revision: note.revision },
        { headers: this.headers, responseType: 'blob' },
      ),
    );
  }
}
