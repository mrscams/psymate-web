import { TestBed } from '@angular/core/testing';

import { ListPagerComponent, pageSlots } from './list-pager.component';

function render(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(ListPagerComponent);
  for (const [key, value] of Object.entries({
    label: 'Pagination des comptes',
    pageSize: 10,
    ...inputs,
  })) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const numbers = (el: HTMLElement) =>
  [...el.querySelectorAll('li')].map((li) => li.textContent?.replace(/\s+/g, ''));

describe('pageSlots', () => {
  it('première, dernière, courante et deux voisines ; ellipse si elle cache 2 pages ou plus', () => {
    expect(pageSlots(1, 1)).toEqual([1]);
    expect(pageSlots(1, 2)).toEqual([1, 2]);
    expect(pageSlots(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageSlots(1, 6)).toEqual([1, 2, 3, 'gap', 6]);
    expect(pageSlots(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageSlots(1, 8)).toEqual([1, 2, 3, 'gap', 8]);
    expect(pageSlots(5, 12)).toEqual([1, 'gap', 4, 5, 6, 'gap', 12]);
    expect(pageSlots(4, 8)).toEqual([1, 2, 3, 4, 5, 'gap', 8]);
    expect(pageSlots(8, 8)).toEqual([1, 'gap', 6, 7, 8]);
  });
});

describe('ListPagerComponent', () => {
  it('une seule page : rien', () => {
    const { el } = render({ page: 1, count: 7, total: 7 });
    expect(el.querySelector('nav')).toBeNull();
  });

  it('« 1 2 3 … 8 » : plage sur le total, page courante marquée, bornes', () => {
    const { el } = render({ page: 2, count: 10, total: 75 });
    expect(el.querySelector('nav')?.getAttribute('aria-label')).toBe('Pagination des comptes');
    expect(el.querySelector('.range')?.textContent?.trim()).toBe('11–20 sur 75');
    expect(numbers(el)).toEqual(['‹Précédente', '1', '2', '3', '…', '8', 'Suivante›']);
    // L'ellipse ne compte pas pour les lecteurs d'écran.
    expect(el.querySelector('li .gap')?.closest('li')?.getAttribute('aria-hidden')).toBe('true');
    const current = el.querySelector('[aria-current="page"]');
    expect(current?.textContent?.trim()).toBe('2');
    expect(current?.getAttribute('aria-label')).toBe('Page 2');
    expect(el.querySelector<HTMLButtonElement>('button.previous')?.disabled).toBe(false);
    expect(el.querySelector<HTMLButtonElement>('button.next')?.disabled).toBe(false);
  });

  it('dernière page : Suivante inactive ; un numéro, Précédente et Suivante remontent la page', () => {
    const { fixture, el } = render({ page: 8, count: 5, total: 75 });
    expect(el.querySelector('.range')?.textContent?.trim()).toBe('71–75 sur 75');
    expect(el.querySelector<HTMLButtonElement>('button.next')?.disabled).toBe(true);
    const chosen: number[] = [];
    fixture.componentInstance.pageChange.subscribe((n) => chosen.push(n));
    el.querySelector<HTMLButtonElement>('button.previous')?.click();
    el.querySelector<HTMLButtonElement>('button[aria-label="Page 1"]')?.click();
    // La page courante ne se redemande pas.
    el.querySelector<HTMLButtonElement>('button[aria-label="Page 8"]')?.click();
    expect(chosen).toEqual([7, 1]);
  });

  it('compact : chevrons seuls, nommés', () => {
    const { el } = render({ page: 1, count: 10, total: 30, compact: true });
    const previous = el.querySelector('button.previous');
    expect(previous?.textContent?.trim()).toBe('‹');
    expect(previous?.getAttribute('aria-label')).toBe('Page précédente');
    expect(el.querySelector('button.next')?.getAttribute('aria-label')).toBe('Page suivante');
  });
});
