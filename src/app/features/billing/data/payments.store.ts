import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { WriteOutcome } from './invoice.store';
import { InvoiceFile } from './invoices.api';
import { PaymentsApi } from './payments.api';
import {
  ExportInput,
  hasOtherMode,
  JournalFilters,
  PaymentPage,
  PaymentTotals,
  periodRange,
  toPaymentQuery,
} from './payments.model';
import { PaymentsWriteApi } from './payments-write.api';

/** « Autre » sur une période : lu sur la dernière lecture sans filtre de mode (fiche 37). */
interface OtherProbe {
  /** `from|to` de la période lue. */
  key: string;
  present: boolean;
}

interface PaymentsState {
  filters: JournalFilters | null;
  page: Loadable<PaymentPage>;
  /** Curseur de la page affichée (null : la première). */
  cursor: string | null;
  /** Pile des curseurs des pages précédentes (« Précédent »). */
  previous: (string | null)[];
  other: OtherProbe | null;
}

const initialState: PaymentsState = {
  filters: null,
  page: idle(),
  cursor: null,
  previous: [],
  other: null,
};

function periodKey(filters: JournalFilters): string {
  const { from, to } = periodRange(filters.period);
  return `${from}|${to}`;
}

/**
 * Journal des encaissements (fiche 37). Une instance par page. Les lignes sont dans l'ordre du
 * serveur (date de réception décroissante) et les totaux sont ceux de `totals`, servis avec chaque
 * page pour toute la période : le store ne trie, ne filtre ni n'additionne rien. Pagination par pile
 * de curseurs (Précédent · Suivant), comme la liste des factures. Après une annulation, la page
 * affichée et ses totaux sont relus.
 */
export const PaymentsStore = signalStore(
  withState(initialState),
  withComputed(({ page, previous, filters, other }) => ({
    items: computed(() => page().data?.items ?? []),
    totals: computed<PaymentTotals | null>(() => page().data?.totals ?? null),
    hasNext: computed(() => (page().data?.nextCursor ?? null) !== null),
    hasPrevious: computed(() => previous().length > 0),
    /**
     * Bouton « Autre » : s'il existe au moins un paiement de ce mode sur la période (dernière lecture
     * sans filtre de mode), ou s'il est le filtre posé.
     */
    showOther: computed(() => {
      const current = filters();
      if (!current) return false;
      if (current.mode === 'other') return true;
      const probe = other();
      return probe !== null && probe.key === periodKey(current) && probe.present;
    }),
  })),
  withMethods((store, api = inject(PaymentsApi), writes = inject(PaymentsWriteApi)) => {
    let request = 0;
    let probeTicket = 0;

    /**
     * Lit la page de `cursor` ; la pile et le curseur ne changent qu'une fois la page arrivée (un
     * échec laisse la page affichée, avec son bandeau). Une réponse dépassée est ignorée.
     */
    async function fetchPage(cursor: string | null, previous: (string | null)[]): Promise<boolean> {
      const filters = store.filters();
      if (!filters) return false;
      const ticket = ++request;
      patchState(store, { page: loading(store.page()) });
      try {
        const page = await api.list(toPaymentQuery(filters), cursor);
        if (ticket !== request) return false;
        patchState(store, { page: loaded(page), cursor, previous });
        if (!filters.mode) {
          patchState(store, {
            other: { key: periodKey(filters), present: hasOtherMode(page.totals) },
          });
        }
        return true;
      } catch (error) {
        if (ticket === request) patchState(store, { page: failed(asProblem(error), store.page()) });
        return false;
      }
    }

    /**
     * Sous un filtre de mode, `byMode` n'a que ce mode : une lecture sans filtre (une ligne) dit si
     * « Autre » existe sur la période, quand aucune lecture sans filtre ne l'a déjà dit.
     */
    async function probeOther(filters: JournalFilters): Promise<void> {
      if (!filters.mode || filters.mode === 'other') return;
      const key = periodKey(filters);
      if (store.other()?.key === key) return;
      const ticket = ++probeTicket;
      try {
        const page = await api.list(periodRange(filters.period), null, 1);
        if (ticket === probeTicket) {
          patchState(store, { other: { key, present: hasOtherMode(page.totals) } });
        }
      } catch {
        // Sans réponse, « Autre » reste caché (le filtre posé, lui, reste affiché).
      }
    }

    /** Relit la page affichée ; si elle est devenue vide et qu'une page précède, recule d'une page. */
    async function reload(): Promise<void> {
      const ok = await fetchPage(store.cursor(), store.previous());
      if (ok && store.items().length === 0 && store.previous().length > 0) {
        const stack = store.previous();
        await fetchPage(stack[stack.length - 1], stack.slice(0, -1));
      }
    }

    return {
      /**
       * Filtres de l'URL : première page, pile vidée. Le contenu précédent reste affiché (grisé)
       * pendant la lecture.
       */
      async load(filters: JournalFilters): Promise<void> {
        patchState(store, { filters });
        void probeOther(filters);
        await fetchPage(null, []);
      },

      reload,

      /** « Suivant » : page de nextCursor, le curseur courant est empilé. */
      async next(): Promise<void> {
        const nextCursor = store.page().data?.nextCursor ?? null;
        if (nextCursor === null || store.page().status === 'loading') return;
        await fetchPage(nextCursor, [...store.previous(), store.cursor()]);
      },

      /** « Précédent » : le dernier curseur empilé est dépilé. */
      async previousPage(): Promise<void> {
        const stack = store.previous();
        if (stack.length === 0 || store.page().status === 'loading') return;
        await fetchPage(stack[stack.length - 1], stack.slice(0, -1));
      },

      /**
       * Annule un paiement (POST …/cancel, idempotent), puis relit la page et ses totaux : la ligne
       * reste, barrée, et le total est celui du serveur. 409 PAYMENT_NOT_CANCELLABLE : rien ne
       * change, rien n'est relu ; 404 : la page est relue (le paiement n'y est plus).
       */
      async cancel(paymentId: string): Promise<WriteOutcome> {
        try {
          await writes.cancel(paymentId);
        } catch (error) {
          const problem = asProblem(error);
          if (problem.status === 404) await reload();
          return { ok: false, problem };
        }
        await reload();
        return { ok: true };
      },

      /** Le reçu (PDF), ou le problème. */
      async receipt(paymentId: string): Promise<InvoiceFile | ApiProblem> {
        try {
          return await writes.receipt(paymentId);
        } catch (error) {
          return asProblem(error);
        }
      },

      /** Le fichier du journal (CSV ou PDF), ou le problème. */
      async exportJournal(input: ExportInput): Promise<InvoiceFile | ApiProblem> {
        try {
          return await api.export(input);
        } catch (error) {
          return asProblem(error);
        }
      },
    };
  }),
);

/** Un fichier reçu (et non un ApiProblem). */
export function isFile(value: InvoiceFile | ApiProblem): value is InvoiceFile {
  return 'blob' in value;
}
