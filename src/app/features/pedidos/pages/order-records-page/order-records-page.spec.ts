import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../../../core/config/api.config';
import { AuthService } from '../../../../core/services/auth.service';
import { OrderRecordsService } from '../../../../core/services/order-records.service';
import { OrderRecordsPageComponent } from './order-records-page';

describe('Notas activas', () => {
  let page: OrderRecordsPageComponent;
  let http: HttpTestingController;
  let service: OrderRecordsService;
  const ordersUrl = API_BASE_URL + '/orders/';
  const scheduled = { orderId: '0001-26', clientName: 'Ana', operationalStatus: 'PROGRAMADA' };
  const onRoute = {
    orderId: '0002-26',
    clientName: 'Sofía',
    operationalStatus: 'EN_CAMINO',
    assignedDriver: { id: 1, name: 'Bruno' },
    billingStatus: 'POR_COBRAR',
  };
  const delivered = { ...onRoute, operationalStatus: 'ENTREGADO' };

  beforeEach(async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAdmin: () => false,
            canAssignDriver: () => false,
            getAccessToken: () => 'test',
          },
        },
      ],
    });
    service = TestBed.inject(OrderRecordsService);
    http = TestBed.inject(HttpTestingController);
    page = TestBed.createComponent(OrderRecordsPageComponent).componentInstance;
    http.expectOne(ordersUrl).flush([scheduled, onRoute]);
    await Promise.resolve();
  });
  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('inicia en Programadas y busca en cualquier pestaña sin perder la anterior', () => {
    expect(page.tabs().map((tab) => tab.key)).toEqual([
      'programada',
      'por-recoger',
      'entregado',
      'cliente-entrega',
    ]);
    expect(page.filteredRecords().map((r) => r.orderId)).toEqual([scheduled.orderId]);
    for (const term of [' SOFIA ', '0002', 'Bruno', 'en ruta']) {
      page.searchControl.setValue(term);
      expect(page.filteredRecords().map((r) => r.orderId)).toEqual([onRoute.orderId]);
    }
    page.searchControl.setValue('por cobrar');
    expect(page.filteredRecords()).toHaveLength(0);
    page.searchControl.setValue('');
    expect(page.filteredRecords()[0].orderId).toBe(scheduled.orderId);
    page.searchControl.setValue('Ana');
    page.selectFolder('por-recoger');
    expect(page.searchControl.value).toBe('');
    expect(page.filteredRecords()[0].orderId).toBe(onRoute.orderId);
  });

  it('actualiza entregas, conserva cobranza y descarta selecciones que ya no se ven', async () => {
    page.selectFolder('por-recoger');
    page.toggleSelectAll();
    expect(page.selectedCount()).toBe(1);
    const refresh = service.refreshDeliveries();
    http
      .expectOne(ordersUrl + 'deliveries/?sync=1')
      .flush({ [scheduled.orderId]: 'PROGRAMADA', [onRoute.orderId]: 'ENTREGADO' });
    await Promise.resolve();
    http.expectOne(ordersUrl).flush([scheduled, delivered]);
    await refresh;
    expect(page.filteredRecords()).toHaveLength(0);
    expect(page.selectedCount()).toBe(0);
    expect(page.tabs().map((tab) => tab.count)).toEqual([1, 0, 1, 0]);
    page.selectFolder('entregado');
    expect(page.filteredRecords()[0].orderId).toBe(onRoute.orderId);
    expect(page.filteredRecords()[0].billingStatus).toBe('POR_COBRAR');
    const next = service.refreshDeliveries();
    http
      .expectOne(ordersUrl + 'deliveries/?sync=1')
      .flush({ [scheduled.orderId]: 'PROGRAMADA', [onRoute.orderId]: 'ENTREGADO' });
    await next;
    http.expectNone(ordersUrl);
  });

  it('detecta a los tres segundos una entrega asignada desde otra pantalla', async () => {
    page.searchControl.setValue('Ana');
    await vi.advanceTimersByTimeAsync(3000);
    const check = http.expectOne(ordersUrl + 'deliveries/?sync=1');
    await vi.advanceTimersByTimeAsync(3000);
    http.expectNone(ordersUrl + 'deliveries/?sync=1');
    check.flush({ [scheduled.orderId]: 'ENTREGADO', [onRoute.orderId]: 'EN_CAMINO' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(ordersUrl).flush([{ ...scheduled, operationalStatus: 'ENTREGADO' }, onRoute]);
    await vi.advanceTimersByTimeAsync(0);
    expect(page.filteredRecords()[0].operationalStatus).toBe('ENTREGADO');
    expect(page.searchControl.value).toBe('Ana');
    expect(page.tabs().map((tab) => tab.count)).toEqual([0, 1, 1, 0]);
    page.searchControl.setValue('');
    expect(page.filteredRecords()).toHaveLength(0);
  });

  it('evita descargar la lista completa cuando no hay entregas nuevas', async () => {
    const refresh = service.refreshDeliveries();
    http
      .expectOne(ordersUrl + 'deliveries/?sync=1')
      .flush({ [scheduled.orderId]: 'PROGRAMADA', [onRoute.orderId]: 'EN_CAMINO' });
    await refresh;
    http.expectNone(ordersUrl);
  });
});
