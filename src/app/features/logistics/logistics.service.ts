import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { API_BASE_URL } from '../../core/config/api.config';

export interface Item {
  id: number;
  name: string;
  quantity: number;
}
export interface Movement {
  at: string;
  by: string;
  user: number;
  action: string;
  amount?: string;
  driver?: boolean | string;
  comment?: string;
  date?: string;
}
export interface Task {
  orderId: string;
  clientName: string;
  neighborhood: string;
  revision: string;
  version: number;
  delivered: boolean;
  collected: boolean;
  deliveryDate: string | null;
  pickupDate: string | null;
  deliveryDriver: string;
  pickupDriver: string;
  deliveryDriverId: number | null;
  pickupDriverId: number | null;
  failed: boolean;
  comment: string;
  issues: (Item & { reason: string })[];
  items?: Item[];
  authorized: string | null;
  paid: string;
  balance: string | null;
  payAtOffice: boolean;
  resolved: boolean;
  history: Movement[];
}

export function mexicoDay(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(now);
}
export function shiftDay(day: string, delta: number) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

@Injectable({ providedIn: 'root' })
export class LogisticsService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private url = API_BASE_URL + '/logistics/';
  private get options() {
    return { headers: { Authorization: 'Token ' + this.auth.getAccessToken() }, timeout: 15000 };
  }
  list(since: string) {
    return firstValueFrom(
      this.http.get<{ stamp: string; rows: Task[] } | null>(this.url, {
        ...this.options,
        params: { since },
      }),
    );
  }
  assign(kind: string, orders: string[], driver: number | null) {
    return firstValueFrom(this.http.post(this.url, { kind, orders, driver }, this.options));
  }
  change(row: Task, action: string, fields: object) {
    return firstValueFrom(
      this.http.post(
        this.url + encodeURIComponent(row.orderId) + '/',
        {
          action,
          revision: row.revision,
          version: row.version,
          ...fields,
        },
        this.options,
      ),
    );
  }
}
