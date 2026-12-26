import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { DriverNotesService } from '../../../../core/services/driver-notes.service';
import { MiRutaPageComponent } from './mi-ruta-page';

describe('Mis notas del chofer', () => {
  const pending = {
    orderId: '0001-26',
    clientName: 'Cliente Uno',
    neighborhood: 'La Paz',
    revision: 'a',
    signed: false,
  };
  const signed = { ...pending, orderId: '0002-26', clientName: 'Cliente Dos', signed: true };
  const api = { list: vi.fn(), pdf: vi.fn(), sign: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    api.list.mockResolvedValue([pending, signed]);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { userSession: signal({ displayName: 'Chofer Demo' }) } },
        { provide: DriverNotesService, useValue: api },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('filters by signature and never offers a second signature', async () => {
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('article')).toHaveLength(1);
    expect(element.querySelectorAll('article .primary')).toHaveLength(1);
    element.querySelectorAll<HTMLButtonElement>('nav button')[1].click();
    fixture.detectChanges();
    expect(element.querySelector('article')?.textContent).toContain('Cliente Dos');
    expect(element.querySelector('article .primary')).toBeNull();
    expect(element.textContent).not.toContain('Mi Ruta');
    expect(element.textContent).not.toContain('Excel');
  });

  it('busca también en firmadas y recupera los pendientes al limpiar', async () => {
    const page = TestBed.createComponent(MiRutaPageComponent).componentInstance;
    await page.refresh();
    page.query.set('cliente DOS');
    expect(page.visible()).toEqual([signed]);
    page.query.set('la paz');
    expect(page.visible()).toEqual([pending, signed]);
    page.query.set('');
    expect(page.visible()).toEqual([pending]);
  });

  it('actualiza asignaciones sin perder la búsqueda ni dejar temporizadores al salir', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    const page = fixture.componentInstance;
    api.list.mockResolvedValueOnce([]);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    page.query.set('uno');
    expect(page.visible()).toEqual([]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(page.visible()).toEqual([pending]);
    api.list.mockResolvedValueOnce([signed]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(page.visible()).toEqual([]);
    expect(page.query()).toBe('uno');
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(9000);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it('pausa al ocultar la pantalla, al ver el PDF y al firmar', async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    const page = fixture.componentInstance;
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    hidden.mockReturnValue(true);
    page.onResume();
    await vi.advanceTimersByTimeAsync(12000);
    expect(api.list).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    page.onResume();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.list).toHaveBeenCalledTimes(2);
    api.pdf.mockResolvedValueOnce(null);
    await page.openPdf(pending);
    await vi.advanceTimersByTimeAsync(6000);
    page.startSign(pending);
    page.name.set('Laura');
    await vi.advanceTimersByTimeAsync(6000);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(page.name()).toBe('Laura');
    page.list();
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it('no superpone consultas y descarta respuestas tardías durante la firma', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    const page = fixture.componentInstance;
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    let reject!: (error: Error) => void;
    api.list.mockReturnValueOnce(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    await vi.advanceTimersByTimeAsync(10000);
    expect(page.loading()).toBe(false);
    expect(page.visible()).toEqual([pending]);
    expect(api.list).toHaveBeenCalledTimes(2);
    page.startSign(pending);
    reject(new Error('Sin red'));
    await vi.advanceTimersByTimeAsync(10000);
    expect(page.error()).toBe('');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('conserva las notas al fallar la red y reintenta automáticamente', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    const page = fixture.componentInstance;
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    api.list.mockRejectedValueOnce(new Error('Sin red'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(page.visible()).toEqual([pending]);
    expect(page.error()).toBe('');
    api.list.mockResolvedValueOnce([signed]);
    await vi.advanceTimersByTimeAsync(6000);
    expect(page.visible()).toEqual([]);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it('retira las notas y detiene la actualización si se revoca el acceso', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    api.list.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await vi.advanceTimersByTimeAsync(30000);
    expect(fixture.componentInstance.notes()).toEqual([]);
    expect(fixture.componentInstance.error()).toContain('acceso');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('requires ink and ignores attempts to sign a completed document', async () => {
    const fixture = TestBed.createComponent(MiRutaPageComponent);
    const page = fixture.componentInstance;
    page.startSign(signed);
    expect(page.active()).toBeNull();
    page.startSign(pending);
    expect(page.name()).toBe('Cliente Uno');
    await page.save();
    expect(api.sign).not.toHaveBeenCalled();
  });
});
