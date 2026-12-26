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
    vi.clearAllMocks();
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
