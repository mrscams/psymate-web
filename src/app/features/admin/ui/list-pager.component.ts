import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';

import { formatLocale } from '../../../core/i18n';

/** Une case de la pagination : un numéro de page, ou une ellipse entre deux plages. */
export type PageSlot = number | 'gap';

/**
 * Pages à montrer : la première, la dernière, la courante et deux voisines, une ellipse dans chaque
 * trou (« 1 … 4 5 6 … 12 ») ; une ellipse qui ne cacherait qu'une page est remplacée par elle.
 */
export function pageSlots(page: number, pageCount: number): PageSlot[] {
  // Trois numéros autour de la page, même au bord : « 1 2 3 … 8 », « 1 … 6 7 8 ».
  const near =
    page === 1 ? [2, 3] : page === pageCount ? [page - 2, page - 1] : [page - 1, page + 1];
  const shown = new Set([1, pageCount, page, ...near]);
  const pages = [...shown].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const slots: PageSlot[] = [];
  pages.forEach((n, index) => {
    const previous = pages[index - 1];
    if (index > 0 && n - previous === 2) slots.push(previous + 1);
    else if (index > 0 && n - previous > 2) slots.push('gap');
    slots.push(n);
  });
  return slots;
}

/**
 * Après un changement de page : le haut de la nouvelle page revient à l'écran et prend le focus
 * (le bouton cliqué peut devenir inactif, sur la première ou la dernière page). L'élément visé a
 * tabindex="-1" s'il n'est pas focalisable de lui-même.
 */
export function revealPage(target: HTMLElement | null | undefined): void {
  if (!target) return;
  target.focus({ preventScroll: true });
  // jsdom (tests) n'a pas scrollIntoView.
  if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
}

/**
 * Pagination d'une liste de l'administration : « 11–20 sur 47 · ‹ Précédente 1 2 3 4 5 Suivante › »
 * (G Q111 de l'API : numéro de page et total). Des boutons, pas des liens : la page n'est pas dans
 * l'URL. Rien quand la liste tient sur une page.
 */
@Component({
  selector: 'pm-list-pager',
  template: `
    @if (pageCount() > 1) {
      <nav class="pager" [class.compact]="compact()" [attr.aria-label]="label()">
        <p class="range" aria-live="polite">{{ range() }}</p>
        <ul class="steps">
          <li>
            <button
              type="button"
              class="step previous"
              [disabled]="page() === 1"
              [attr.aria-label]="compact() ? previousLabel : null"
              (click)="pageChange.emit(page() - 1)"
            >
              <span aria-hidden="true" class="chevron">‹</span>
              @if (!compact()) {
                <span i18n="Bouton de la page précédente@@admin.pager.previous">Précédente</span>
              }
            </button>
          </li>
          @for (slot of slots(); track $index) {
            <li [attr.aria-hidden]="slot === 'gap' ? 'true' : null">
              @if (slot === 'gap') {
                <span class="gap" aria-hidden="true">…</span>
              } @else {
                <button
                  type="button"
                  class="number"
                  [class.current]="slot === page()"
                  [attr.aria-current]="slot === page() ? 'page' : null"
                  [attr.aria-label]="pageLabel(slot)"
                  (click)="choose(slot)"
                >
                  {{ number(slot) }}
                </button>
              }
            </li>
          }
          <li>
            <button
              type="button"
              class="step next"
              [disabled]="page() === pageCount()"
              [attr.aria-label]="compact() ? nextLabel : null"
              (click)="pageChange.emit(page() + 1)"
            >
              @if (!compact()) {
                <span i18n="Bouton de la page suivante@@admin.pager.next">Suivante</span>
              }
              <span aria-hidden="true" class="chevron">›</span>
            </button>
          </li>
        </ul>
      </nav>
    }
  `,
  styleUrl: './list-pager.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListPagerComponent {
  /** Page affichée, 1 pour la première. */
  readonly page = input.required<number>();
  /** Lignes de la page affichée. */
  readonly count = input.required<number>();
  /** Lignes qui respectent les filtres, toutes pages confondues. */
  readonly total = input.required<number>();
  readonly pageSize = input.required<number>();
  /** Nom de la navigation pour les lecteurs d'écran (« Pagination des comptes »). */
  readonly label = input.required<string>();
  /** Colonne étroite (file de vérification) : chevrons seuls, la plage au-dessus des numéros. */
  readonly compact = input(false, { transform: booleanAttribute });

  /** Page demandée (1 pour la première). */
  readonly pageChange = output<number>();

  /** Nombres selon la locale de formatage de core/i18n (« 1 234 »), jamais LOCALE_ID seul. */
  private readonly numbers = new Intl.NumberFormat(formatLocale(inject(LOCALE_ID)));

  protected readonly previousLabel = $localize`:Nom du bouton de la page précédente@@admin.pager.previousLabel:Page précédente`;
  protected readonly nextLabel = $localize`:Nom du bouton de la page suivante@@admin.pager.nextLabel:Page suivante`;

  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );
  protected readonly slots = computed(() => pageSlots(this.page(), this.pageCount()));

  protected readonly range = computed(() => {
    const start = (this.page() - 1) * this.pageSize() + 1;
    const from = this.number(start);
    const to = this.number(start + this.count() - 1);
    const total = this.number(this.total());
    return $localize`:Plage de lignes affichée sur le total@@admin.pager.rangeOf:${from}:from:–${to}:to: sur ${total}:total:`;
  });

  protected pageLabel(slot: number): string {
    const page = this.number(slot);
    return $localize`:Nom d'un bouton de numéro de page@@admin.pager.pageNumber:Page ${page}:page:`;
  }

  protected number(value: number): string {
    return this.numbers.format(value);
  }

  protected choose(page: number): void {
    if (page !== this.page()) this.pageChange.emit(page);
  }
}
