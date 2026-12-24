import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tourSteps } from '@shared/ui/product-tour';
import { userInspectorTour } from '../identity-tour';
import { AdminUserConversations } from './admin-user-conversations';
import { UserConversationReader } from './user-conversation-reader';

const item = (id: string, title: string) => ({
  id,
  title,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
  isArchived: false,
  isDeleted: id === 'b',
  messages: 0,
});

/** 分頁對閱讀器的檢視；閱讀器自己的請求與稽核不在此測試範圍內。 */
function fakeReader() {
  const selected = signal<string | null>(null);
  return {
    search: signal(''),
    includeDeleted: signal(true),
    page: signal({ items: [item('a', '週報'), item('b', '公文')], total: 2, offset: 0 }),
    loading: signal(false),
    error: signal<string | null>(null),
    detail: signal(null),
    reading: signal(false),
    readError: signal<string | null>(null),
    selected,
    paged: signal(false),
    table: null,
    start: vi.fn(),
    searchChanged: vi.fn(),
    deletedChanged: vi.fn(),
    read: vi.fn((id: string) => selected.set(id)),
    close: vi.fn(() => selected.set(null)),
  };
}

function setup(narrow: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: narrow,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  const reader = fakeReader();
  TestBed.configureTestingModule({
    providers: [{ provide: UserConversationReader, useValue: reader }],
  });
  const fixture = TestBed.createComponent(AdminUserConversations);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, reader, root };
}

describe('AdminUserConversations', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists conversations beside an empty reading pane and starts the audited listing', () => {
    const { reader, root } = setup(false);
    expect(reader.start).toHaveBeenCalledOnce();
    expect(root.querySelectorAll('.conversation-item')).toHaveLength(2);
    expect(root.querySelector('.conversation-filter')?.textContent).toContain('2 段');
    expect(root.querySelector('.conversation-body')?.classList).not.toContain('is-reading');
    expect(root.querySelector('.reading-empty')?.textContent).toContain('選取左側對話');
    expect(root.querySelector('.conversation-item[data-conversation="b"]')?.textContent).toContain(
      '已刪除',
    );
  });

  it('marks the chosen conversation and switches the narrow layout to reading', async () => {
    const { fixture, reader, root } = setup(true);
    // jsdom 的視窗固定寬 1024px，返回鈕被寬螢幕樣式隱藏而留不住焦點，所以改看 focus() 呼叫在誰身上。
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    root.querySelector<HTMLButtonElement>('.conversation-item[data-conversation="b"]')!.click();
    await fixture.whenStable();
    expect(reader.read).toHaveBeenCalledWith('b');
    expect(root.querySelector('.conversation-body')?.classList).toContain('is-reading');
    expect(
      root.querySelector('.conversation-item[data-conversation="b"]')?.getAttribute('aria-current'),
    ).toBe('true');
    expect(focus.mock.contexts.at(-1)).toBe(root.querySelector('.reading-back'));
  });

  it('returns from the reading to the same row', async () => {
    const { fixture, reader, root } = setup(true);
    root.querySelector<HTMLButtonElement>('.conversation-item[data-conversation="a"]')!.click();
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('.reading-back')!.click();
    await fixture.whenStable();
    expect(reader.close).toHaveBeenCalledOnce();
    expect(root.querySelector('.conversation-body')?.classList).not.toContain('is-reading');
    expect(document.activeElement).toBe(
      root.querySelector('.conversation-item[data-conversation="a"]'),
    );
  });

  it('renders every conversation tour target inside the tab', () => {
    const { root } = setup(false);
    const prefix = 'nx-admin-user-inspector nx-admin-user-conversations ';
    const targets = tourSteps(userInspectorTour({ audit: false, conversations: true })).map(
      (step) => step.target,
    );
    expect(targets.every((target) => target.startsWith(prefix))).toBe(true);
    for (const target of targets)
      expect(root.querySelector(target.slice(prefix.length)), target).not.toBeNull();
  });
});
