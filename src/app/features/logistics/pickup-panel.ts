import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LogisticsService, Task, mexicoDay } from './logistics.service';

@Component({
  selector: 'app-pickup-panel',
  imports: [FormsModule, CurrencyPipe, DatePipe],
  styleUrl: './pickup-panel.scss',
  templateUrl: './pickup-panel.html',
})
export class PickupPanel {
  readonly row = input.required<Task>();
  readonly office = input(false);
  readonly changed = output<string>();
  readonly sync = output<void>();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly mode = signal('');
  private api = inject(LogisticsService);
  private snapshot?: Task;
  amount: number | null = null;
  date = '';
  comment = '';
  lines: { id: number; name: string; limit: number; missing: number; damaged: number }[] = [];
  readonly today = mexicoDay();
  start(mode: string) {
    const r = this.row();
    this.snapshot = r;
    this.error.set('');
    this.mode.set(mode);
    this.amount = mode === 'pay' ? Number(r.balance) : null;
    this.date = r.pickupDate && r.pickupDate >= this.today ? r.pickupDate : this.today;
    this.comment = '';
    this.lines = (r.items || []).map((i) => ({ ...i, limit: i.quantity, missing: 0, damaged: 0 }));
  }
  async submit() {
    const r = this.snapshot;
    if (!r || this.busy()) return;
    const mode = this.mode();
    const action = mode === 'partial' ? 'pay' : mode;
    const fields: Record<string, unknown> = {};
    if (action === 'pay' || action === 'authorize') {
      if (
        this.amount === null ||
        this.amount < 0 ||
        (action === 'pay' && (!this.amount || this.amount > Number(r.balance))) ||
        (mode === 'partial' && this.amount >= Number(r.balance))
      ) {
        this.error.set('Revisa el importe y el saldo pendiente.');
        return;
      }
      fields['amount'] = String(this.amount);
    }
    if (action === 'reschedule') fields['date'] = this.date;
    if (action === 'failed' || action === 'report') fields['comment'] = this.comment;
    if (action === 'report') {
      const issues = this.lines
        .flatMap((i) => [
          { id: i.id, reason: 'Faltante', quantity: i.missing },
          { id: i.id, reason: 'Daño', quantity: i.damaged },
        ])
        .filter((i) => i.quantity > 0);
      if (
        !issues.length ||
        this.lines.some((i) => i.missing + i.damaged > i.limit || i.missing < 0 || i.damaged < 0)
      ) {
        this.error.set('Indica cuántos artículos faltan o se dañaron, sin exceder lo rentado.');
        return;
      }
      fields['issues'] = issues;
    }
    if (r.version !== this.row().version || r.revision !== this.row().revision) {
      this.start('');
      this.error.set('La nota cambió. Revisa los datos antes de continuar.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.change(r, action, fields);
      this.mode.set('');
      this.changed.emit(
        (
          {
            complete: 'Recolección completa',
            report: 'Incidencia enviada a oficina',
            failed: 'Aviso enviado a oficina',
            authorize: 'Importe autorizado',
            pay: 'Pago registrado',
            defer: 'Pago pendiente en oficina',
            resolve: 'Incidencia resuelta',
            reschedule: 'Recolección reprogramada',
          } as Record<string, string>
        )[action],
      );
    } catch (e: any) {
      this.error.set(
        e.error?.detail ||
          (Array.isArray(e.error)
            ? e.error[0]
            : 'No se pudo confirmar. Verifica los datos y la conexión.'),
      );
      this.sync.emit();
    } finally {
      this.busy.set(false);
    }
  }
}
