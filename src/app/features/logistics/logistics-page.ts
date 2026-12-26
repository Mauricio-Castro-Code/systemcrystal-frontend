import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal, linkedSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { fromEvent, interval, merge } from 'rxjs';
import { TeamService } from '../../core/services/team.service';
import { NotificationService } from '../../shared/services/notification.service';
import { LogisticsService, Task, mexicoDay, shiftDay } from './logistics.service';
import { PickupPanel } from './pickup-panel';

@Component({
  imports: [CurrencyPipe, DatePipe, FormsModule, MatIconModule, PickupPanel],
  templateUrl: './logistics-page.html',
  styleUrl: './logistics-page.scss',
})
export class LogisticsPage {
  readonly api = inject(LogisticsService);
  readonly team = inject(TeamService);
  readonly notify = inject(NotificationService);
  readonly drivers = computed(() =>
    this.team.members().filter((d) => d.isActive && d.role === 'chofer'),
  );
  readonly today = mexicoDay();
  readonly tomorrow = shiftDay(this.today, 1);
  readonly day = signal(this.today);
  readonly kind = signal('delivery');
  readonly status = signal('open');
  readonly query = signal('');
  readonly driver = signal('');
  readonly rows = signal<Task[]>([]);
  readonly saving = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  private stamp = '';
  private request = 0;
  private checking = false;
  readonly tabs = [
    ['delivery', 'Entregas'],
    ['pickup', 'Recolecciones'],
    ['issues', 'Incidencias'],
    ['summary', 'Choferes'],
  ];
  readonly filters = [
    ['open', 'Pendientes'],
    ['free', 'Sin asignar'],
    ['assigned', 'Asignadas'],
    ['done', 'Completadas'],
  ];
  readonly openIssues = computed(
    () => this.rows().filter((r) => r.issues.length && !r.resolved).length,
  );
  date(r: Task, kind = this.kind()) {
    return kind === 'delivery' ? r.deliveryDate : r.pickupDate;
  }
  done(r: Task, kind = this.kind()) {
    return kind === 'delivery' ? r.delivered : r.collected;
  }
  person(r: Task, kind = this.kind()) {
    return kind === 'delivery' ? r.deliveryDriver : r.pickupDriver;
  }
  readonly overdue = computed(
    () =>
      this.rows().filter((r) => !this.done(r) && this.date(r) && this.date(r)! < this.today).length,
  );
  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.rows()
      .filter((r) => {
        if (
          q &&
          ![r.clientName, r.orderId, r.neighborhood, r.deliveryDriver, r.pickupDriver]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
          return false;
        if (this.kind() === 'issues')
          return r.issues.length && r.resolved === (this.status() === 'done');
        const date = this.date(r);
        if (this.day() === 'late') {
          if (!date || date >= this.today || this.done(r)) return false;
        } else if ((date || 'none') !== this.day()) return false;
        if (this.status() === 'done') return this.done(r);
        if (this.done(r)) return false;
        return this.status() === 'open' || (this.status() === 'assigned') === !!this.person(r);
      })
      .sort(
        (a, b) =>
          (this.date(a) || '').localeCompare(this.date(b) || '') ||
          a.clientName.localeCompare(b.clientName),
      );
  });
  readonly selected = linkedSignal<Task[], Set<string>>({
    source: this.visible,
    computation: (rows, prev) =>
      new Set(rows.filter((r) => prev?.value.has(r.orderId)).map((r) => r.orderId)),
  });
  readonly summary = computed(() =>
    this.drivers().map((d) => {
      const rows = this.rows(),
        day = this.day();
      const deliveries = rows.filter((r) => r.deliveryDriverId === +d.id && r.deliveryDate === day);
      const pickups = rows.filter((r) => r.pickupDriverId === +d.id && r.pickupDate === day);
      const cash = rows
        .flatMap((r) => r.history)
        .filter(
          (e) =>
            e.action === 'Cobro' &&
            e.driver === true &&
            e.user === +d.id &&
            mexicoDay(new Date(e.at)) === day,
        );
      return {
        name: d.displayName,
        deliveries: deliveries.length,
        delivered: deliveries.filter((r) => r.delivered).length,
        pickups: pickups.length,
        collected: pickups.filter((r) => r.collected).length,
        issues: pickups.filter((r) => r.issues.length).length,
        cash: cash.reduce((sum, e) => sum + Number(e.amount), 0),
        due: pickups.filter((r) => r.payAtOffice).reduce((sum, r) => sum + Number(r.balance), 0),
      };
    }),
  );
  constructor() {
    void this.team.loadMembers();
    void this.load();
    merge(interval(5000), fromEvent(document, 'visibilitychange'), fromEvent(window, 'online'))
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (!document.hidden && !this.checking && !this.saving()) void this.load(true);
      });
  }
  async load(automatic = false) {
    const id = ++this.request;
    this.checking = true;
    try {
      const data = await this.api.list(automatic ? this.stamp : '');
      if (id === this.request) {
        if (data) {
          this.rows.set(data.rows);
          this.stamp = data.stamp;
        }
        this.error.set('');
      }
    } catch {
      if (id === this.request) this.error.set('No se pudo actualizar la agenda. Reintentando…');
    } finally {
      if (id === this.request) {
        this.checking = false;
        this.loading.set(false);
      }
    }
  }
  switchTab(tab: string) {
    this.kind.set(tab);
    this.status.set('open');
    this.selected.set(new Set());
    this.query.set('');
    if (tab === 'summary' && ['late', 'none'].includes(this.day())) this.day.set(this.today);
  }
  choose(value: string) {
    if (!value) return;
    this.day.set(value);
    this.status.set('open');
    this.selected.set(new Set());
  }
  step(n: number) {
    this.choose(shiftDay(['late', 'none'].includes(this.day()) ? this.today : this.day(), n));
  }
  toggle(id: string) {
    const ids = new Set(this.selected());
    if (!ids.delete(id)) ids.add(id);
    this.selected.set(ids);
  }
  selectNone() {
    this.selected.set(new Set());
  }
  selectAll() {
    this.selected.set(
      new Set(
        this.selected().size === this.visible().length ? [] : this.visible().map((r) => r.orderId),
      ),
    );
  }
  async assign() {
    const ids = [...this.selected()];
    if (!ids.length || !this.driver() || this.saving()) return;
    const driver = this.drivers().find((d) => String(d.id) === String(this.driver()));
    if (!driver && this.driver() !== 'none') return;
    if (
      !window.confirm(
        driver
          ? '¿Asignar ' + ids.length + ' servicio(s) a ' + driver.displayName + '?'
          : '¿Quitar la asignación de ' + ids.length + ' servicio(s)?',
      )
    )
      return;
    this.saving.set(true);
    try {
      await this.api.assign(this.kind(), ids, driver ? Number(driver.id) : null);
      this.selected.set(new Set());
      this.notify.success('Asignación actualizada.');
    } catch {
      this.notify.error('No se pudo asignar el grupo. Revisa las notas y el chofer.');
    } finally {
      await this.load();
      this.saving.set(false);
    }
  }
}
