import { Signal } from '@angular/core';

import { asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';

/** Lignes par page des listes de l'administration (le contrat accepte 1..200). */
export const ADMIN_PAGE_SIZE = 10;

/** Page d'une liste paginée par numéro (G Q111 de l'API) : les lignes et le total des filtres. */
export interface NumberedPage<T> {
  items: T[];
  /** Lignes qui respectent les filtres, toutes pages confondues. */
  total: number;
}

/** Nombre de pages d'un total (au moins 1, pour une liste vide). */
export function pageCount(total: number, size: number = ADMIN_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size));
}

/** Liste affichée une page à la fois : la page chargée et son numéro (1 pour la première). */
export interface PagedState<P extends NumberedPage<unknown>> {
  page: Loadable<P>;
  pageNumber: number;
}

export function firstPageState<P extends NumberedPage<unknown>>(): PagedState<P> {
  return { page: idle(), pageNumber: 1 };
}

/** Signaux de l'état paginé, tels que les expose un SignalStore. */
export interface PagedSignals<P extends NumberedPage<unknown>> {
  page: Signal<Loadable<P>>;
  pageNumber: Signal<number>;
}

export interface Pager {
  /** Relit la page affichée (après une écriture, ou pour réessayer). */
  reload(): Promise<boolean>;
  /** Repart de la première page (filtres changés). */
  first(): Promise<boolean>;
  /** Va à la page n (1 pour la première). */
  goTo(n: number): Promise<boolean>;
}

/**
 * Navigation d'une liste paginée par numéro, pour les stores de la feature. Pendant le chargement,
 * la page précédente reste affichée (état « loading » avec données) ; en erreur elle est conservée
 * avec le problème. Une page vidée par une écriture (dernier compte suspendu, dossier traité)
 * renvoie sur la dernière page qui existe encore. Une réponse dépassée par une demande plus
 * récente est ignorée ; un numéro demandé pendant un chargement aussi. Chaque méthode dit si la page demandée est affichée.
 */
export function numberedPager<P extends NumberedPage<unknown>>(
  store: PagedSignals<P>,
  patch: (changes: Partial<PagedState<P>>) => void,
  fetch: (page: number) => Promise<P>,
): Pager {
  let request = 0;

  async function show(n: number, reset = false): Promise<boolean> {
    const ticket = ++request;
    // Filtres changés : le numéro repart à 1 tout de suite, pour que « Réessayer » après une erreur
    // relise la première page des nouveaux filtres, pas l'ancien numéro.
    patch(reset ? { page: loading(store.page()), pageNumber: 1 } : { page: loading(store.page()) });
    try {
      const page = await fetch(n);
      if (ticket !== request) return false;
      if (page.items.length === 0 && n > 1) return show(Math.min(n - 1, pageCount(page.total)));
      patch({ page: loaded(page), pageNumber: n });
      return true;
    } catch (error) {
      if (ticket === request) patch({ page: failed(asProblem(error), store.page()) });
      return false;
    }
  }

  return {
    reload: () => show(store.pageNumber()),
    first: () => show(1, true),
    goTo: async (n) => {
      const current = store.page();
      // Pendant un chargement, le total affiché peut appartenir aux anciens filtres.
      if (current.status === 'loading') return false;
      const total = current.data?.total ?? 0;
      if (!Number.isInteger(n) || n < 1 || n > pageCount(total)) return false;
      if (n === store.pageNumber() && current.status === 'loaded') return false;
      return show(n);
    },
  };
}
