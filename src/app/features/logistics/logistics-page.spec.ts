import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TeamService } from '../../core/services/team.service';
import { NotificationService } from '../../shared/services/notification.service';
import { LogisticsPage } from './logistics-page';
import { LogisticsService, mexicoDay, shiftDay } from './logistics.service';

describe('Agenda de logística', () => {
  const today = mexicoDay();
  const tomorrow = shiftDay(today, 1);
  const base = {
    clientName: 'Laura',
    deliveryDate: today,
    pickupDate: tomorrow,
    delivered: false,
    collected: false,
    issues: [],
    history: [],
  };
  const rows = [
    { ...base, orderId: '0001-26' },
    { ...base, orderId: '2467-26', deliveryDriver: 'Armando' },
    {
      ...base,
      orderId: '0002-26',
      deliveryDate: shiftDay(today, -1),
      pickupDate: today,
      delivered: true,
    },
    { ...base, orderId: '0003-26', deliveryDate: shiftDay(today, -1) },
  ];
  const api = { list: vi.fn(), assign: vi.fn() };
  let page: LogisticsPage;
  beforeEach(async () => {
    vi.resetAllMocks();
    api.list.mockResolvedValue({ stamp: '1', rows });
    TestBed.configureTestingModule({
      providers: [
        { provide: LogisticsService, useValue: api },
        {
          provide: TeamService,
          useValue: {
            loadMembers: vi.fn(),
            members: signal([{ id: '2', displayName: 'Armando', role: 'chofer', isActive: true }]),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    page = TestBed.createComponent(LogisticsPage).componentInstance;
    await Promise.resolve();
  });
  afterEach(() => vi.restoreAllMocks());
  it('agrupa por fecha aunque los folios sean distantes y separa las vencidas', () => {
    expect(page.visible().map((r) => r.orderId)).toEqual(['0001-26', '2467-26']);
    expect(page.overdue()).toBe(1);
    page.selectAll();
    page.switchTab('pickup');
    expect(page.selected().size).toBe(0);
    expect(page.visible().map((r) => r.orderId)).toEqual(['0002-26']);
    page.choose(tomorrow);
    expect(page.visible()).toHaveLength(3);
  });
  it('asigna recolecciones antes de entregar y respeta los filtros', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    page.switchTab('pickup');
    page.choose(tomorrow);
    page.selectAll();
    page.query.set('000');
    page.driver.set('2');
    await page.assign();
    expect(api.assign).toHaveBeenCalledWith('pickup', ['0001-26', '0003-26'], 2);
    expect(page.selected().size).toBe(0);
  });
  it('cuenta solo el efectivo recibido por el chofer en la fecha seleccionada', () => {
    page.rows.set([
      {
        ...page.rows()[0],
        history: [
          {
            action: 'Cobro',
            driver: true,
            amount: '500',
            user: 2,
            by: 'Armando',
            at: today + 'T18:00:00Z',
          },
          {
            action: 'Cobro',
            driver: false,
            amount: '350',
            user: 1,
            by: 'Ventas',
            at: today + 'T18:00:00Z',
          },
        ],
      },
    ]);
    expect(page.summary()[0].cash).toBe(500);
  });
});
