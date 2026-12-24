import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AttendancePersonOptionDto,
  AttendanceRecordDto,
  AttendanceRecordsDto,
  AttendanceRulesDto,
} from '@core/api/schema';
import { AuthService } from '@core/auth/auth-service';
import { WorkspaceSession } from '@core/auth/workspace-session';
import { tourSteps } from '@shared/ui/product-tour';
import { OrganizationApi } from '@features/admin/organization/organization-api';
import { AttendanceApi, type AttendanceRecordFilters } from '../attendance-api';
import { AttendanceRecordsPage } from './attendance-records-page';

const day = (date: string, patch: Partial<AttendanceRecordDto> = {}): AttendanceRecordDto => ({
  date,
  dayType: 'FullDay',
  calendarRemark: null,
  status: 'Present',
  reason: null,
  clockIn: `${date}T08:59:03+08:00`,
  clockOut: `${date}T18:05:41+08:00`,
  expectedClockOut: `${date}T18:00:00+08:00`,
  lateSeconds: 0,
  earlyLeaveSeconds: 0,
  formState: 'None',
  formSeconds: 0,
  adjustedClockOut: null,
  coverage: null,
  shortSeconds: 0,
  gaps: [],
  forms: [],
  ...patch,
});

const records = (patch: Partial<AttendanceRecordsDto> = {}): AttendanceRecordsDto => {
  const data: AttendanceRecordsDto = {
    from: '2026-10-01',
    to: '2026-10-31',
    today: '2026-10-22',
    calendarAvailable: true,
    formsAvailable: true,
    total: 0,
    offset: 0,
    people: [
      {
        userId: 'u1',
        cardNumber: null,
        displayName: '王小明',
        account: 'ming',
        formsAvailable: true,
        hidden: false,
        days: [
          day('2026-10-01', { lateSeconds: 725, coverage: 'Unexplained' }),
          day('2026-10-02', {
            status: 'Anomaly',
            reason: 'NoPunchOrLeave',
            clockIn: null,
            clockOut: null,
            expectedClockOut: null,
            coverage: 'Unexplained',
          }),
        ],
      },
    ],
    ...patch,
  };
  return { ...data, total: patch.total ?? data.people.length };
};

/** 只看得到自己時，人員選單只有本人。 */
const option = (patch: Partial<AttendancePersonOptionDto>): AttendancePersonOptionDto => ({
  userId: null,
  cardNumber: null,
  displayName: '',
  account: null,
  hidden: false,
  holding: true,
  ...patch,
});
const self = [option({ userId: 'u1', displayName: '王小明', account: 'ming' })];
/** 全公司範圍：含不持卡、卡已隱藏的人，以及只有姓名的持有人（依卡號）。 */
const company = [
  ...self,
  option({
    userId: 'u2',
    displayName: '陳小華',
    account: 'hua',
    hidden: true,
    holding: false,
  }),
  option({ cardNumber: '3368', displayName: '陳怡君' }),
];

const rules: AttendanceRulesDto = {
  schedules: [
    {
      dayType: 'FullDay',
      scheduledStart: '08:30:00',
      scheduledEnd: '18:00:00',
      flexStart: '08:00:00',
      flexEnd: '09:00:00',
      workHours: 9.5,
      breakStart: '12:00:00',
      breakEnd: '13:00:00',
    },
  ],
  rules: [{ title: '遲到', text: '晚於彈性終點上班為遲到。例：上班日 09:10 到，遲到 10 分。' }],
};

function setup(
  read: () => Promise<AttendanceRecordsDto>,
  features = ['attendance.records'],
  people = self,
  scopes = ['own'],
  primaryUnitId: string | null = null,
) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  const generation = signal(1);
  const session = {
    auth: { generation },
    load: vi.fn(async () => true),
    me: signal({ id: 'u1', displayName: '王小明', primaryUnitId }),
    has: (feature: string) => features.includes(feature),
    seesOthers: () => scopes.some((scope) => scope !== 'own'),
    featureName: (id: string) => (id === 'attendance.records' ? '出勤紀錄' : id),
  };
  const api = {
    records: vi.fn((_query: AttendanceRecordFilters, _offset: number, _limit: number) => read()),
    people: vi.fn(async () => people),
    rules: vi.fn(async () => rules),
    exportRecords: vi.fn(async (_query: AttendanceRecordFilters) => new Response('')),
    explanation: vi.fn(async (_query: { date: string; userId?: string; card?: string }) => ({
      date: '2026-10-01',
      dayType: 'FullDay' as const,
      status: 'Anomaly' as const,
      reason: null,
      coverage: 'Unexplained' as const,
      shortSeconds: 725,
      schedule: rules.schedules[0],
      steps: [{ kind: 'Punch' as const, at: '09:12:05', text: '上班刷卡，晚於彈性終點。' }],
      conclusion: '遲到：沒有表單抵掉遲到的 12 分 5 秒，未補足。',
      rules: ['遲到'],
    })),
  };
  const organization = { units: vi.fn(async () => []) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: WorkspaceSession, useValue: session },
      { provide: AuthService, useValue: { generation, guard: () => () => true } },
      { provide: AttendanceApi, useValue: api },
      { provide: OrganizationApi, useValue: organization },
    ],
  });
  const fixture = TestBed.createComponent(AttendanceRecordsPage);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, api, organization };
}

describe('AttendanceRecordsPage', () => {
  const { createObjectURL, revokeObjectURL } = URL;
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });

  /** 攔下下載：記錄 `<a download>` 的檔名，不真的觸發瀏覽器下載。 */
  function captureDownloads() {
    const names: string[] = [];
    Object.assign(URL, { createObjectURL: () => 'blob:records', revokeObjectURL: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    return names;
  }

  it('reads the current month and lists each person by day with readable lateness', async () => {
    const { fixture, root, api, organization } = setup(async () => records());
    await fixture.whenStable();
    expect(api.records).toHaveBeenCalledOnce();
    const [query] = api.records.mock.calls[0];
    expect(query.from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(query.userId).toBeUndefined();
    expect(organization.units).not.toHaveBeenCalled();
    expect(root.querySelector('.records-person-row')?.textContent).toContain('王小明');
    // 小計照狀態標籤數天數，只列有的。
    expect(
      [...root.querySelector('.records-person-summary')!.children].map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(['遲到 1 天', '未刷卡 1 天']);
    const rows = root.querySelectorAll('.records-person-group tr:not(.records-person-row)');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('08:59:03');
    expect(rows[0].textContent).toContain('12 分 5 秒');
    // 狀態標籤寫發生什麼事，原因放在 title。
    const status = rows[1].querySelector('td[nxTableColumn="status"] nx-status-badge')!;
    expect(status.textContent?.trim()).toBe('未刷卡');
    expect(status.getAttribute('title')).toBe('沒有刷卡，也沒有假單');
    // 人員欄只在第一天出現、跨過他的每一天，並列出遲到、早退與異常天數（0 天也列）。
    const person = rows[0].querySelector('.records-person-cell')!;
    expect(person.getAttribute('rowspan')).toBe('2');
    expect(person.textContent).toContain('王小明');
    expect(person.textContent).toContain('未刷卡 1 天');
    expect(rows[1].querySelector('.records-person-cell')).toBeNull();
    // 遲到的上班直接標色；沒刷卡也沒表單補足在上下班格標「未刷卡」。
    expect(rows[0].querySelector('.records-time-flag')?.textContent).toContain('08:59:03');
    expect(rows[1].querySelectorAll('.records-missing')).toHaveLength(2);
    expect(root.querySelector('.records-forms-unavailable')).toBeNull();
    expect(root.querySelector('.records-calendar-unavailable')).toBeNull();
    // 查詢列只有區間與含放假日（只看得到自己時沒有人員選單）。
    expect(root.querySelectorAll('nx-query-bar nx-checkbox')).toHaveLength(1);
  });

  it('never shows unit or person filters to an account that only sees itself', async () => {
    const { fixture, root, api, organization } = setup(
      async () => records(),
      ['attendance.records', 'organization'],
    );
    // 第一次畫面（讀取中）就是最終版面：不先佔位再消失，也不讀兩份選單。
    fixture.detectChanges();
    expect(root.querySelector('.records-person, .records-unit')).toBeNull();
    await fixture.whenStable();
    fixture.componentInstance.query.set('includeDaysOff', true);
    fixture.detectChanges();
    expect(root.querySelector('.records-person, .records-unit')).toBeNull();
    expect(api.people).not.toHaveBeenCalled();
    expect(organization.units).not.toHaveBeenCalled();
  });

  it('starts with the signed-in person and their primary unit', async () => {
    const { fixture, api } = setup(
      async () => records(),
      ['attendance.records', 'organization'],
      company,
      ['all'],
      'unit-1',
    );
    await fixture.whenStable();
    const page = fixture.componentInstance;
    expect(api.records).toHaveBeenCalledOnce();
    expect(api.records.mock.calls[0][0]).toMatchObject({ userId: 'u1', unitId: 'unit-1' });
    expect(api.people).toHaveBeenCalledWith('unit-1', expect.anything());
    expect(page.query.chips()).toEqual([]);
    expect(page.suggestions()[0]).toContain('我');
    // 換單位改看那個單位的所有人；重設回到自己。
    page.query.set('unitId', 'unit-2');
    page.query.apply();
    await fixture.whenStable();
    expect(api.records.mock.calls.at(-1)![0]).toMatchObject({
      userId: undefined,
      unitId: 'unit-2',
    });
    expect(page.suggestions()[0]).toContain('哪些人');
    page.query.reset();
    expect(page.draft()).toMatchObject({ person: 'u1', unitId: 'unit-1' });
  });

  it('starts with only the person when the units are not readable', async () => {
    const { fixture, api } = setup(
      async () => records(),
      ['attendance.records'],
      company.filter((person) => person.userId !== 'u1'),
      ['own', 'managed-tree'],
      'unit-1',
    );
    await fixture.whenStable();
    expect(api.records.mock.calls[0][0]).toMatchObject({ userId: 'u1', unitId: undefined });
    // 本人沒持過卡、不在名單上：選單仍寫出選的是誰，不顯示成「所有人」。
    expect(fixture.componentInstance.personOptions()[1]).toEqual({
      value: 'u1',
      label: '王小明',
      tags: [{ label: '不在名單' }],
    });
  });

  it('keeps the person list when only unrelated query fields change', async () => {
    const { fixture, root, api } = setup(async () => records(), ['attendance.records'], self, [
      'own',
      'unit',
    ]);
    // 看得到別人時一開始就有人員欄位，即使單位內只有自己。
    fixture.detectChanges();
    expect(root.querySelector('.records-person')).not.toBeNull();
    await fixture.whenStable();
    fixture.componentInstance.showCoverage('Pending');
    await fixture.whenStable();
    expect(api.people).toHaveBeenCalledOnce();
    expect(root.querySelector('.records-person')).not.toBeNull();
  });

  it('marks forms and calendar as unavailable when the document system is down', async () => {
    const down = records({ calendarAvailable: false, formsAvailable: false });
    down.people[0].formsAvailable = false;
    down.people[0].days = [
      day('2026-10-05', {
        dayType: 'Unknown',
        status: 'Undetermined',
        reason: 'DayTypeUnknown',
        formState: 'Unavailable',
      }),
    ];
    const { fixture, root } = setup(async () => down);
    await fixture.whenStable();
    expect(root.querySelector('.records-forms-unavailable')?.textContent).toContain('表單無法取得');
    expect(root.querySelector('.records-calendar-unavailable')?.textContent).toContain(
      '假日行事曆無法取得',
    );
    const row = root.querySelector('.records-person-group tr:not(.records-person-row)')!;
    expect(row.textContent).toContain('無法判定');
    expect(row.querySelector('.records-unavailable')?.textContent).toContain('無法取得');
  });

  it('flags a person whose forms cannot be matched while the rest are available', async () => {
    const data = records();
    data.people.push({
      ...data.people[0],
      userId: 'u2',
      displayName: '陳小華',
      account: 'hua',
      formsAvailable: false,
      hidden: true,
      days: [day('2026-10-01', { formState: 'Unavailable' })],
    });
    const { fixture, root } = setup(async () => data);
    await fixture.whenStable();
    const groups = root.querySelectorAll('.records-person-row');
    expect(groups[0].textContent).not.toContain('表單無法取得');
    expect(groups[1].textContent).toContain('表單無法取得');
    expect(groups[1].textContent).toContain('已隱藏');
    // 沒有卡號對應頁的權限時只標示，不給連結。
    expect(groups[1].querySelector('a.records-badge-link')).toBeNull();
    expect(root.querySelector('.records-forms-unavailable')).toBeNull();
  });

  it('offers units only to accounts that can read the organization', async () => {
    const { fixture, organization } = setup(
      async () => records(),
      ['attendance.records', 'organization'],
      self,
      ['all'],
    );
    await fixture.whenStable();
    expect(organization.units).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.unitNodes()).not.toBeNull();
  });

  it('picks units from the tree, all units first and the parents as the trigger path', async () => {
    const { fixture, organization } = setup(
      async () => records(),
      ['attendance.records', 'organization'],
      self,
      ['all'],
    );
    const unit = (id: string, name: string, parentId: string | null, sortOrder = 0) => ({
      id,
      name,
      parentId,
      sortOrder,
      enabled: true,
    });
    organization.units.mockResolvedValueOnce([
      unit('c', '星河科技股份有限公司（總公司）', null),
      unit('r', '研發處', 'c'),
      unit('p', '平台部', 'r'),
    ] as never);
    await fixture.whenStable();
    expect(fixture.componentInstance.unitNodes()!.map((node) => [node.label, node.parent])).toEqual(
      [
        ['星河科技股份有限公司（總公司）', null],
        ['研發處', 'c'],
        ['平台部', 'r'],
      ],
    );
    fixture.componentInstance.query.set('unitId', 'p');
    fixture.detectChanges();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector(
      '.records-unit [role="combobox"]',
    )!;
    expect(trigger.getAttribute('aria-label')).toBe('單位（含下層）');
    expect(trigger.getAttribute('title')).toBe('星河科技股份有限公司（總公司） › 研發處 › 平台部');
  });

  it('picks people from the roster list, including holders without an account', async () => {
    const { fixture, root, api } = setup(async () => records(), ['attendance.records'], company, [
      'all',
    ]);
    await fixture.whenStable();
    const options = fixture.componentInstance.personOptions();
    expect(options.map((option) => option.label)).toEqual(['所有人', '王小明', '陳小華', '陳怡君']);
    expect(options.slice(1).map((option) => [option.description, option.tags])).toEqual([
      ['ming', []],
      ['hua', [{ label: '已不持卡' }, { label: '已隱藏' }]],
      ['卡號 3368', [{ label: '尚未綁帳號' }]],
    ]);

    fixture.componentInstance.query.commit({ person: options[3].value });
    await fixture.whenStable();
    const [query] = api.records.mock.calls.at(-1)!;
    expect(query.card).toBe('3368');
    expect(query.userId).toBeUndefined();
    expect(root.querySelector('.query-chip, nx-query-bar')?.textContent).toContain('陳怡君');
  });

  it('puts the unit before the person and lists only the people of the chosen unit', async () => {
    const { fixture, root, api } = setup(
      async () => records(),
      ['attendance.records', 'organization'],
      company,
      ['all'],
    );
    await fixture.whenStable();
    const fields = [...root.querySelectorAll('nx-query-bar .ui-field')].map((field) =>
      field.classList.contains('records-unit')
        ? 'unit'
        : field.classList.contains('records-person')
          ? 'person'
          : '',
    );
    expect(fields.filter(Boolean)).toEqual(['unit', 'person']);
    expect(api.people).toHaveBeenLastCalledWith('', expect.anything());

    // 換單位就清掉已選的人並依單位重讀；清回所有單位時保留選的人。
    const page = fixture.componentInstance;
    page.query.set('person', 'u2');
    page.query.set('unitId', 'unit-1');
    await fixture.whenStable();
    expect(page.draft().person).toBe('');
    expect(api.people).toHaveBeenLastCalledWith('unit-1', expect.anything());
    page.query.set('person', 'u1');
    page.query.set('unitId', '');
    expect(page.draft().person).toBe('u1');
  });

  it('shows today with the arrival time, the expected clock-out and the clock-out as updated in the evening', async () => {
    const data = records();
    data.people[0] = {
      ...data.people[0],
      days: [
        day('2026-10-22', {
          status: 'Undetermined',
          reason: 'DayInProgress',
          clockIn: '2026-10-22T07:50:54+08:00',
          clockOut: null,
          expectedClockOut: '2026-10-22T17:30:00+08:00',
        }),
      ],
    };
    const { fixture, root } = setup(async () => data);
    await fixture.whenStable();
    const row = root.querySelector('.records-person-group tr:not(.records-person-row)')!;
    expect(row.querySelector('.records-today')?.textContent).toContain('今天');
    // 應下班由上班時間先算出，讓人知道幾點能走。
    const expected = row.querySelector('td[nxTableColumn="expected"]')!;
    expect(expected.textContent).toContain('17:30');
    expect(expected.getAttribute('title')).toBe('依今天的上班時間算出，下班刷卡晚上才更新');
    expect(row.querySelector('td[nxTableColumn="clockIn"]')?.textContent).toContain('07:50:54');
    // 中午只先匯入到當時的刷卡：下班格不寫時間、也不是「未刷卡」。
    const clockOut = row.querySelector('td[nxTableColumn="clockOut"]')!;
    expect(clockOut.querySelector('.records-pending')?.textContent?.trim()).toBe('晚上更新');
    expect(clockOut.querySelector('.records-missing')).toBeNull();
    expect(row.querySelector('nx-status-badge')?.getAttribute('title')).toBe(
      '今天還沒結束，下班刷卡晚上才更新',
    );
  });

  it('marks holders without an account and shows the calendar remark of a day off', async () => {
    const data = records();
    data.people[0] = {
      ...data.people[0],
      userId: null,
      cardNumber: '3368',
      displayName: '陳怡君',
      account: null,
      formsAvailable: false,
      days: [
        day('2026-10-10', {
          dayType: 'DayOff',
          calendarRemark: '國慶日',
          status: 'DayOff',
          clockIn: null,
          clockOut: null,
          expectedClockOut: null,
        }),
      ],
    };
    const { fixture, root } = setup(async () => data);
    await fixture.whenStable();
    const head = root.querySelector('.records-person-row')!;
    expect(head.textContent).toContain('尚未綁帳號');
    expect(head.textContent).toContain('卡號 3368');
    // 沒有帳號本來就查不到表單，不重複標「表單無法取得」。
    expect(head.textContent).not.toContain('表單無法取得');
    expect(root.querySelector('.records-remark')?.textContent).toContain('國慶日');
  });

  it('marks a person on hidden cards and links to them when the cards page is granted', async () => {
    const data = records();
    data.people[0] = { ...data.people[0], hidden: true };
    const { fixture, root } = setup(async () => data, ['attendance.records', 'attendance.cards']);
    await fixture.whenStable();
    const link = root.querySelector('.records-person-row a.records-badge-link')!;
    expect(link.textContent).toContain('已隱藏');
    expect(link.getAttribute('href')).toContain('status=hidden');
    expect(link.getAttribute('href')).toContain('search=');
  });

  it('pages by person and returns to the first page when the filters change', async () => {
    const { fixture, root, api } = setup(async () => records({ total: 45 }));
    await fixture.whenStable();
    expect(api.records.mock.calls[0].slice(1, 3)).toEqual([0, 20]);
    expect(root.querySelector('.ui-count-label')?.textContent).toContain('45 人');
    expect(root.querySelector('nx-table-pagination')).not.toBeNull();

    expect(root.querySelector('nx-table-pagination')?.textContent).toContain('45 人');
    fixture.componentInstance.table.turn(1);
    await fixture.whenStable();
    expect(api.records.mock.calls.at(-1)!.slice(1, 3)).toEqual([20, 20]);
    fixture.componentInstance.table.resize(50);
    await fixture.whenStable();
    expect(api.records.mock.calls.at(-1)!.slice(1, 3)).toEqual([0, 50]);

    fixture.componentInstance.table.turn(1);
    fixture.componentInstance.query.commit({ includeDaysOff: true });
    await fixture.whenStable();
    const [query, offset] = api.records.mock.calls.at(-1)!;
    expect([query.includeDaysOff, offset]).toEqual([true, 0]);
  });

  it('builds the days of a person only once they scroll near, keeping a placeholder until then', async () => {
    const observers: { callback: IntersectionObserverCallback; target?: Element }[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly entry: { callback: IntersectionObserverCallback; target?: Element };
        constructor(callback: IntersectionObserverCallback) {
          this.entry = { callback };
          observers.push(this.entry);
        }
        observe(target: Element) {
          this.entry.target = target;
        }
        disconnect() {}
      },
    );
    const days = Array.from({ length: 300 }, (_, index) =>
      day(new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10)),
    );
    const data = records();
    data.people = [
      data.people[0],
      { ...data.people[0], userId: 'u2', displayName: '陳小華', days },
    ];
    const { fixture, root } = setup(async () => data);
    await fixture.whenStable();
    const groups = () => [...root.querySelectorAll<HTMLElement>('tbody.records-person-group')];
    const dayRows = (group: HTMLElement) =>
      group.querySelectorAll('tr:not(.records-person-row):not(.records-pending)').length;
    expect(groups()).toHaveLength(2);
    expect(groups().map(dayRows)).toEqual([0, 0]);
    // 佔位依天數估計高度；段首列（手機的姓名）照常在。
    expect(
      groups()[1]
        .querySelector<HTMLElement>('.records-pending td')
        ?.style.getPropertyValue('--records-days'),
    ).toBe('300');
    expect(groups()[1].querySelector('.records-person-row')?.textContent).toContain('陳小華');

    const near = observers.find((observer) => observer.target === groups()[1])!;
    near.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await fixture.whenStable();
    expect(groups().map(dayRows)).toEqual([0, 300]);
  });

  it('shows the judgement rules from the server in the header panel', async () => {
    const { fixture, root, api } = setup(async () => records());
    await fixture.whenStable();
    expect(api.rules).toHaveBeenCalledOnce();
    const schedule = root.querySelector('.records-rules .info-table')!;
    expect(schedule.textContent).toContain('上班日');
    expect(schedule.textContent).toContain('08:30–18:00');
    expect(schedule.textContent).toContain('08:00–09:00');
    expect(schedule.textContent).toContain('上班＋9.5 小時');
    expect(root.querySelector('.records-rules .info-terms')?.textContent).toContain(
      '09:10 到，遲到 10 分',
    );
  });

  it('exports the applied filters and saves the file under the server name', async () => {
    const { fixture, root, api } = setup(async () => records());
    await fixture.whenStable();
    const downloads = captureDownloads();
    let finish!: (response: Response) => void;
    api.exportRecords.mockReturnValueOnce(new Promise<Response>((resolve) => (finish = resolve)));
    const button = root.querySelector<HTMLButtonElement>('.records-export')!;
    expect(button.textContent).toContain('匯出 Excel');

    button.click();
    await fixture.whenStable();
    // 匯出期間按鈕轉圈並擋下重複送出；用 aria-disabled 而不是 disabled，焦點才留在按鈕上。
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.textContent).toContain('匯出中');
    button.click();
    expect(api.exportRecords).toHaveBeenCalledOnce();
    expect(api.exportRecords.mock.calls[0][0]).toEqual(api.records.mock.calls[0][0]);

    finish(
      new Response('xlsx', {
        headers: {
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent('出勤紀錄_20261001-20261031_20261022_100000.xlsx')}`,
        },
      }),
    );
    await vi.waitFor(() =>
      expect(downloads).toEqual(['出勤紀錄_20261001-20261031_20261022_100000.xlsx']),
    );
    await fixture.whenStable();
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(root.querySelector('.records-export-error')).toBeNull();
  });

  it('reports a failed export without downloading anything', async () => {
    const { fixture, root, api } = setup(async () => records());
    await fixture.whenStable();
    const downloads = captureDownloads();
    api.exportRecords.mockRejectedValueOnce(new Error('network down'));

    root.querySelector<HTMLButtonElement>('.records-export')!.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('.records-export-error')).not.toBeNull();
    });
    expect(downloads).toEqual([]);
  });

  it('finds every tour target and mentions units only when they can be chosen', async () => {
    const { fixture, root } = setup(
      async () => records(),
      ['attendance.records', 'organization'],
      self,
      ['all'],
    );
    await fixture.whenStable();
    const tour = fixture.componentInstance.tour();
    expect(root.querySelector('nx-feature-page nx-product-tour-button')).not.toBeNull();
    expect(
      tourSteps(tour)
        .map((step) => step.description)
        .join(),
    ).toContain('單位（含下層）');
    for (const step of tourSteps(tour))
      expect(
        root.querySelector(step.target.replace(/^nx-attendance-records-page /, '')),
        step.target,
      ).not.toBeNull();
  });

  it('narrows the table to unexplained days from the switch before the query fields', async () => {
    const { fixture, root, api } = setup(async () => records());
    await fixture.whenStable();
    expect(api.records.mock.calls[0][0].coverage).toBeUndefined();
    expect(root.querySelector('.records-person-flags')?.textContent).toContain('未補足 2 天');

    const unexplained = [
      ...root.querySelectorAll<HTMLButtonElement>('.records-coverage button'),
    ].find((button) => button.textContent?.includes('未補足'))!;
    unexplained.click();
    await fixture.whenStable();
    expect(api.records.mock.calls.at(-1)![0].coverage).toBe('Unexplained');
  });

  it('opens how a day was judged next to its status, with the rules it cites', async () => {
    HTMLElement.prototype.showPopover ??= function () {};
    HTMLElement.prototype.hidePopover ??= function () {};
    const { fixture, root, api } = setup(async () => records());
    await fixture.whenStable();
    const status = root.querySelector<HTMLButtonElement>('.records-explain')!;
    status.click();
    await fixture.whenStable();
    expect(api.explanation.mock.calls[0][0]).toEqual({ date: '2026-10-01', userId: 'u1' });
    expect(status.getAttribute('aria-expanded')).toBe('true');
    const panel = root.querySelector('.record-explanation')!;
    expect(panel.textContent).toContain('王小明 · 10/01（四）');
    expect(panel.textContent).toContain('上班刷卡，晚於彈性終點。');
    expect(panel.textContent).toContain('遲到：沒有表單抵掉遲到的 12 分 5 秒，未補足。');
    expect(panel.querySelector('dd')?.textContent).toContain('晚於彈性終點上班為遲到');
  });

  it('shows each form as a card and the day as waiting on a form', async () => {
    const data = records();
    data.people[0].days = [
      day('2026-10-05', {
        clockIn: '2026-10-05T09:03:06+08:00',
        lateSeconds: 186,
        earlyLeaveSeconds: 900,
        clockOut: '2026-10-05T17:45:00+08:00',
        expectedClockOut: '2026-10-05T18:00:00+08:00',
        formState: 'Filed',
        formSeconds: 1800,
        adjustedClockOut: '2026-10-05T18:03:06+08:00',
        coverage: 'Pending',
        shortSeconds: 1086,
        gaps: [
          {
            kind: 'Late',
            startsAt: '2026-10-05T09:00:00+08:00',
            endsAt: '2026-10-05T09:03:06+08:00',
          },
          {
            kind: 'EarlyLeave',
            startsAt: '2026-10-05T17:45:00+08:00',
            endsAt: '2026-10-05T18:00:00+08:00',
          },
        ],
        forms: [
          {
            desNo: 'L-1',
            kind: 'Leave',
            title: '特休',
            startsAt: '2026-10-05T08:30:00+08:00',
            endsAt: '2026-10-05T09:00:00+08:00',
            flowStatus: 'Decide',
            currentSigner: null,
            currentStep: null,
            approved: true,
          },
          {
            desNo: 'L-2',
            kind: 'Leave',
            title: '事假',
            startsAt: '2026-10-05T17:45:00+08:00',
            endsAt: '2026-10-05T18:30:00+08:00',
            flowStatus: 'Send',
            currentSigner: '林雅婷',
            currentStep: '主管',
            approved: false,
          },
        ],
      }),
    ];
    const { fixture, root } = setup(async () => data);
    await fixture.whenStable();
    const row = root.querySelector('.records-person-group tr:not(.records-person-row)')!;
    const forms = row.querySelectorAll('nx-gd-form-list li');
    expect([...forms].map((form) => form.getAttribute('data-flow'))).toEqual(['Decide', 'Send']);
    expect(forms[0].textContent).toContain('L-1');
    expect(forms[0].textContent).toContain('08:30–09:00');
    expect(forms[1].textContent).toContain('等待 林雅婷（主管）');
    // 狀態欄只有標籤；補足欄寫差額、狀態與缺口時段，緊鄰表單欄對照。
    expect(
      [...row.querySelectorAll('td[nxTableColumn="status"] nx-status-badge')].map((badge) =>
        badge.textContent?.trim(),
      ),
    ).toEqual(['遲到', '早退']);
    const gap = row.querySelector('.records-gap-cell')!;
    expect(gap.getAttribute('data-tone')).toBe('warning');
    expect(gap.querySelector('.records-short')?.textContent?.trim()).toBe('差 18 分 6 秒');
    expect(gap.querySelector('.records-gap-head nx-status-badge')?.textContent?.trim()).toBe(
      '流程中',
    );
    expect(
      [...gap.querySelectorAll('.records-gaps li')].map(
        (item) =>
          `${item.querySelector('span')?.textContent} ${item.querySelector('time')?.textContent}`,
      ),
    ).toEqual(['遲到 09:00–09:03:06', '早退 17:45–18:00']);
    expect(row.querySelector('.records-adjusted')?.textContent?.trim()).toBe('扣表單 18:03:06');
    expect(row.querySelector('.records-time-flag')?.getAttribute('title')).toBe(
      '遲到 3 分 6 秒・流程中',
    );
    expect(root.querySelector('.records-person-flags')?.textContent).toContain('流程中 1 天');
  });

  it('does not offer an export when nobody is listed', async () => {
    const { fixture, root } = setup(async () => records({ people: [] }));
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('.records-export')!.disabled).toBe(true);
  });
});
