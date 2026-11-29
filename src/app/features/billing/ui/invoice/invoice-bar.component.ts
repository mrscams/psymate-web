import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import { Invoice } from '../../data/invoice-draft.model';
import { canCredit, isCreditNote } from '../../data/invoice.model';
import { displayStatus } from '../../data/invoices.model';
import { InvoiceStatusComponent } from '../invoices/invoice-status.component';
import { documentTitle, longDay } from './invoice-labels';

/**
 * Barre d'une facture émise (fiche 36, Structure 1 ; maquette 04, `.ed-head`) : retour vers la
 * liste, numéro en titre (police à chasse fixe, lu avec le statut), statut, « {patient} · émise le
 * … » ; à la fin « Envoyer » et « Télécharger le PDF » (contour), menu *Plus* (Dupliquer, Créer un
 * avoir). Facture annulée : ni « Envoyer » ni « Créer un avoir » ; avoir : « Télécharger le PDF »
 * seul (maquette 04, cadres « Facture annulée » et « Avoir »). Aucune action de modification ni de
 * suppression : un document émis ne change plus.
 */
@Component({
  selector: 'pm-invoice-bar',
  imports: [MatButtonModule, MatMenuModule, RouterLink, InvoiceStatusComponent],
  templateUrl: './invoice-bar.component.html',
  styleUrl: './invoice-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceBarComponent {
  readonly invoice = input.required<Invoice>();
  readonly locale = input.required<string>();

  /** « Envoyer », avec le bouton (le focus y revient à la fermeture du dialogue). */
  readonly sent = output<void>();
  readonly pdf = output<void>();
  readonly duplicated = output<void>();
  readonly credited = output<void>();

  protected readonly status = computed(() => displayStatus(this.invoice()));
  protected readonly credit = computed(() => isCreditNote(this.invoice()));
  protected readonly voided = computed(() => this.invoice().status === 'void');
  /** « Envoyer » : une facture ni annulée ni avoir (maquette 04). */
  protected readonly sendable = computed(() => !this.credit() && !this.voided());
  protected readonly creditable = computed(() => canCredit(this.invoice()));

  protected readonly a11yTitle = computed(() =>
    documentTitle(this.invoice().number ?? '', this.status()),
  );

  protected readonly issued = computed(() => longDay(this.invoice().issueDate, this.locale()));

  protected readonly moreLabel = computed(() =>
    this.creditable()
      ? $localize`:Nom du menu Plus d'une facture émise (maquette 04)@@billing.invoice.more:Plus : dupliquer, créer un avoir`
      : $localize`:Nom du menu Plus d'une facture annulée (maquette 04)@@billing.invoice.moreDuplicate:Plus : dupliquer`,
  );
  protected readonly backLabel = $localize`:Bouton de retour d'une facture émise vers la liste (maquette 04)@@billing.invoice.back:Retour aux factures`;
}
