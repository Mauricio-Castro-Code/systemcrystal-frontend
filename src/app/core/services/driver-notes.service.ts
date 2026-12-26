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
    return firstValueFrom(
      this.http.get<DriverNote[]>(this.base, { headers: this.headers, timeout: 15_000 }),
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
