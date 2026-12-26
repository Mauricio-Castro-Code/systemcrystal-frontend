import { DatePipe } from '@angular/common';
import { PickupPanel } from '../../../logistics/pickup-panel';
import { mexicoDay } from '../../../logistics/logistics.service';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../../../core/services/auth.service';
import {
  DriverNote,
  DriverNotesService,
  Stroke,
} from '../../../../core/services/driver-notes.service';
import { PdfPreviewComponent } from '../../../../shared/components/pdf-preview/pdf-preview';

const SYNC_INTERVAL_MS = 3_000;
const MAX_RETRY_MS = 30_000;

@Component({
  selector: 'app-mi-ruta-page',
  imports: [MatIconModule, PdfPreviewComponent, PickupPanel, DatePipe],
  templateUrl: './mi-ruta-page.html',
  styleUrls: ['./mi-ruta-page.scss', './driver-calendar.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MiRutaPageComponent {
  private readonly api = inject(DriverNotesService);
  private readonly auth = inject(AuthService);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('pad');
  readonly session = this.auth.userSession;
  readonly initials = computed(() =>
    this.session()
      ?.displayName.split(/\s+/)
      .slice(0, 2)
      .map((s) => s.charAt(0))
      .join('')
      .toUpperCase(),
  );
  readonly today = signal('');
  readonly notes = signal<DriverNote[]>([]);
  readonly filter = signal('Por firmar');
  readonly query = signal('');
  readonly day = signal('');
  readonly message = signal('');
  readonly scheduled = computed(() =>
    this.notes().filter(
      (n) => !this.day() || (n.pickup ? n.pickup.pickupDate : n.deliveryDate) === this.day(),
    ),
  );
  readonly pending = computed(() => this.scheduled().filter((n) => !n.pickup && !n.signed).length);
  readonly readyToCharge = computed(
    () =>
      this.notes().filter((n) => n.pickup && !n.pickup.payAtOffice && Number(n.pickup.balance) > 0)
        .length,
  );
  readonly todayISO = mexicoDay();
  readonly tabs = computed(() => [
    { title: 'Por firmar', count: this.pending() },
    { title: 'Firmadas', count: this.scheduled().filter((n) => !n.pickup && n.signed).length },
    {
      title: 'Recoger',
      count: this.scheduled().filter((n) => n.pickup && !n.pickup.collected).length,
    },
  ]);
  afterPickup(message: string) {
    this.message.set(message);
    void this.refresh(true);
  }
  readonly visible = computed(() => {
    const normalize = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const query = normalize(this.query());
    return this.scheduled().filter((note) =>
      query
        ? [note.orderId, note.clientName, note.neighborhood].some(
            (value) => value && normalize(value).includes(query),
          )
        : this.filter() === 'Recoger'
          ? !!note.pickup
          : !note.pickup && note.signed === (this.filter() === 'Firmadas'),
    );
  });

  selectTab(title: string) {
    this.query.set('');
    this.filter.set(title);
    this.message.set('');
  }

  readonly active = signal<DriverNote | null>(null);
  readonly mode = signal<'list' | 'pdf' | 'sign'>('list');
  readonly pdf = signal<Blob | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly justSigned = signal(false);
  readonly name = signal('');
  readonly hasInk = signal(false);
  readonly strokeCount = signal(0);
  private cameFromPdf = false;
  private strokes: Stroke[] = [];
  private pointer: number | null = null;
  private request = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private syncing = false;
  private retryDelay = SYNC_INTERVAL_MS;
  readonly syncDelayed = signal(false);
  private readonly dateFormat = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Mexico_City',
  });

  ngOnInit() {
    void this.refresh();
  }

  ngOnDestroy() {
    this.stopSync();
  }

  private stopSync() {
    clearTimeout(this.timer);
    // Ignora también la respuesta de una consulta iniciada en la lista.
    ++this.request;
    this.syncing = false;
  }

  @HostListener('window:online')
  @HostListener('document:visibilitychange')
  onResume() {
    if (document.hidden) {
      clearTimeout(this.timer);
    } else if (this.mode() === 'list') {
      void this.refresh(true);
    }
  }

  async refresh(silent = false) {
    if (this.syncing || this.mode() !== 'list' || document.hidden) return;
    clearTimeout(this.timer);
    const id = ++this.request;
    this.syncing = true;
    if (!silent) {
      this.loading.set(true);
      this.error.set('');
    }
    this.today.set(this.dateFormat.format(new Date()));
    let retry = true;
    try {
      const notes = await this.api.list();
      if (id !== this.request) return;
      this.notes.set(notes);
      this.error.set('');
      this.syncDelayed.set(false);
      this.retryDelay = SYNC_INTERVAL_MS;
    } catch (error) {
      if (id !== this.request) return;
      const denied = error instanceof HttpErrorResponse && [401, 403].includes(error.status);
      if (denied || !silent || this.error()) {
        this.notes.set([]);
        this.error.set(
          denied
            ? 'No tienes acceso a estas notas.'
            : 'No se pudieron cargar tus notas. Intenta actualizar.',
        );
      } else {
        this.syncDelayed.set(true);
      }
      retry = !denied;
      this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
    } finally {
      if (id === this.request) {
        this.syncing = false;
        this.loading.set(false);
        // Programar después de recibir la respuesta evita acumular solicitudes en redes lentas.
        if (retry && !document.hidden) {
          this.timer = setTimeout(() => void this.refresh(true), this.retryDelay);
        }
      }
    }
  }

  list() {
    if (this.saving()) return;
    if (this.justSigned()) this.selectTab('Por firmar');
    this.active.set(null);
    this.mode.set('list');
    this.pdf.set(null);
    this.justSigned.set(false);
    this.clear();
    this.name.set('');
    void this.refresh();
  }

  back() {
    if (this.saving()) return;
    if (this.mode() === 'sign' && this.cameFromPdf) {
      this.mode.set('pdf');
      this.clear();
      this.error.set('');
    } else this.list();
  }

  async openPdf(note: DriverNote) {
    this.stopSync();
    const id = this.request;
    this.active.set(note);
    this.mode.set('pdf');
    this.pdf.set(null);
    this.error.set('');
    this.loading.set(true);
    window.scrollTo(0, 0);
    try {
      const file = await this.api.pdf(note);
      if (id === this.request) this.pdf.set(file);
    } catch (e) {
      if (id === this.request) this.showError(e);
    } finally {
      if (id === this.request) this.loading.set(false);
    }
  }

  startSign(note: DriverNote) {
    if (note.pickup || note.signed || this.saving()) return;
    this.stopSync();
    this.cameFromPdf = this.mode() === 'pdf';
    this.error.set('');
    this.active.set(note);
    this.name.set(note.clientName);
    this.mode.set('sign');
    this.clear();
    window.scrollTo(0, 0);
  }

  private showError(e: unknown) {
    const status = e instanceof HttpErrorResponse ? e.status : 0;
    this.error.set(
      status === 409 || status === 404 || status === 403
        ? 'La nota cambió o ya no está disponible. Vuelve a Mis notas para actualizar.'
        : status === 429
          ? 'Espera un momento antes de volver a intentarlo.'
          : this.mode() === 'sign'
            ? 'No se pudo confirmar la firma. Revisa la conexión e inténtalo de nuevo.'
            : 'No se pudo abrir el PDF. Inténtalo de nuevo.',
    );
  }

  begin(event: PointerEvent) {
    if (this.saving() || this.pointer !== null || event.button !== 0) return;
    if (this.strokes.length >= 100) {
      this.error.set('Límite de trazos. Borra o deshaz para continuar.');
      return;
    }
    this.error.set('');
    this.pointer = event.pointerId;
    this.canvas()!.nativeElement.setPointerCapture(event.pointerId);
    this.strokes.push([]);
    this.move(event);
  }

  move(event: PointerEvent) {
    if (this.pointer !== event.pointerId) return;
    const c = this.canvas()!.nativeElement;
    const rect = c.getBoundingClientRect();
    const x = Math.round(
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * c.width,
    );
    const y = Math.round(
      Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) * c.height,
    );
    const stroke = this.strokes.at(-1)!;
    const last = stroke.at(-1);
    if (last && Math.hypot(x - last[0], y - last[1]) < 2) return;
    if (this.strokes.reduce((n, s) => n + s.length, 0) >= 6000) {
      this.error.set('La firma es demasiado larga. Borra y vuelve a intentarlo.');
      return;
    }
    stroke.push([x, y]);
    if (last) this.draw([last, [x, y]]);
  }

  end(event: PointerEvent) {
    if (this.pointer !== event.pointerId) return;
    this.pointer = null;
    const s = this.strokes.at(-1);
    if (s && s.length < 2) this.strokes.pop();
    this.updateInk();
  }

  private draw(stroke: Stroke) {
    const ctx = this.canvas()?.nativeElement.getContext('2d');
    if (!ctx || !stroke.length) return;
    ctx.strokeStyle = '#183569';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(...stroke[0]);
    for (const p of stroke) ctx.lineTo(...p);
    ctx.stroke();
  }

  private updateInk() {
    this.strokeCount.set(this.strokes.length);
    this.hasInk.set(
      this.strokes.some((s) =>
        s.some(([x, y]) => Math.max(Math.abs(x - s[0][0]), Math.abs(y - s[0][1])) >= 20),
      ),
    );
  }

  clear(undo = false) {
    if (this.saving()) return;
    this.pointer = null;
    if (undo) this.strokes.pop();
    else this.strokes = [];
    const c = this.canvas()?.nativeElement;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    this.strokes.forEach((s) => this.draw(s));
    this.updateInk();
    this.error.set('');
  }

  async save() {
    const note = this.active();
    if (
      !note ||
      note.pickup ||
      note.signed ||
      this.saving() ||
      !this.name().trim() ||
      !this.hasInk() ||
      this.pointer !== null
    )
      return;
    this.saving.set(true);
    this.error.set('');
    try {
      const pdf = await this.api.sign(note, this.name().trim(), this.strokes);
      this.active.set({ ...note, signed: true });
      this.pdf.set(pdf);
      this.justSigned.set(true);
      this.strokes = [];
      this.mode.set('pdf');
      window.scrollTo(0, 0);
    } catch (e) {
      this.showError(e);
    } finally {
      this.saving.set(false);
    }
  }

  async signOut() {
    await this.auth.signOut();
    window.location.assign('/login');
  }
}
