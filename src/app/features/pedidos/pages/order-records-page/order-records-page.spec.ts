import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL } from '../../../../core/config/api.config';
import { AuthService } from '../../../../core/services/auth.service';
import { OrderRecordsService } from '../../../../core/services/order-records.service';
import { currentWindow } from './active-period';
import { OrderRecordsPageComponent } from './order-records-page';

describe('Notas activas', () => {
  let page: OrderRecordsPageComponent;
  let http: HttpTestingController;
  let service: OrderRecordsService;
  const ordersUrl = API_BASE_URL + '/orders/';
  const quotation = { schedule: { deliveryDate: '2026-12-31', collectionDate: '2027-01-02' } };
  const scheduled = {
    quotation,
    orderId: '0001-26',
    clientName: 'Ana',
    operationalStatus: 'PROGRAMADA',
  };
  const onRoute = {
    orderId: '0002-26',
    clientName: 'Sofía',
    operationalStatus: 'EN_CAMINO',
    quotation,
    billingStatus: 'POR_COBRAR',
  };
  const delivered = { ...onRoute, operationalStatus: 'ENTREGADO' };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T04:00:00Z'));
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

  it('filtra por estado y busca en cualquier pestaña sin perder la anterior', () => {
    page.selectFolder('programada');
    expect(page.tabs().map((tab) => tab.key)).toEqual([
      'programada',
      'por-recoger',
      'entregado',
      'cliente-entrega',
    ]);
    expect(page.filteredRecords().map((r) => r.orderId)).toEqual([scheduled.orderId]);
    for (const term of [' SOFIA ', '0002', 'en ruta']) {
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

  it('usa la fecha de México, incluye dos días adicionales y usa recolección para entregados', async () => {
    expect(currentWindow()).toEqual({ today: '2026-12-31', end: '2027-01-02' });
    const load = service.loadOrders(true);
    const old = {
      ...scheduled,
      orderId: '0081-26',
      clientName: 'Pasada',
      quotation: { schedule: { deliveryDate: '2026-12-30' } },
    };
    const later = {
      ...scheduled,
      orderId: '0082-26',
      quotation: { schedule: { deliveryDate: '2027-01-03' } },
    };
    const undated = { ...scheduled, orderId: '0083-26', quotation: {} };
    const pickup = {
      ...delivered,
      quotation: { schedule: { deliveryDate: '2026-11-12', collectionDate: '2027-01-02' } },
    };
    http.expectOne(ordersUrl).flush([old, later, undated, pickup, scheduled]);
    await load;
    expect(page.periods().map((p) => p.count)).toEqual([2, 1, 2]);
    expect(page.filteredRecords().map((r) => r.orderId)).toEqual([
      scheduled.orderId,
      pickup.orderId,
    ]);
    page.toggleSelectAll();
    page.selectPeriod('later');
    expect(page.selectedCount()).toBe(0);
    expect(page.filteredRecords()[0].orderId).toBe(later.orderId);
    page.searchControl.setValue('Pasada');
    expect(page.filteredRecords()[0].orderId).toBe(old.orderId);
    page.searchControl.setValue('');
    expect(page.filteredRecords()[0].orderId).toBe(later.orderId);
    page.selectPeriod('review');
    expect(page.filteredRecords().map((r) => r.orderId)).toEqual([old.orderId, undated.orderId]);
    await vi.advanceTimersByTimeAsync(3_000);
    http.expectNone(ordersUrl + 'deliveries/?sync=1');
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
