import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import { InvoiceStatusComponent } from '../invoices/invoice-status.component';

/**
 * Barre de l'éditeur d'une facture (fiche 35, Structure 1 ; maquette 03, `.ed-head`) : retour vers
 * la liste, titre « Nouvelle facture », statut *Brouillon*, état de l'enregistrement automatique
 * (région `role="status"` : « Enregistré à 14:32 », ou « Non enregistré » et « Réessayer »), puis
 * « Supprimer le brouillon » (contour, texte danger), « Aperçu PDF » (contour) et « Émettre la
 * facture » (seule action pleine). Sans brouillon (/facturation/nouvelle) : ni statut ni état, et
 * Supprimer et Aperçu PDF inactifs (`aria-disabled`, maquette 03, cadre 8).
 */
@Component({
  selector: 'pm-invoice-editor-bar',
  imports: [MatButtonModule, RouterLink, InvoiceStatusComponent],
  templateUrl: './editor-bar.component.html',
  styleUrl: './editor-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorBarComponent {
  readonly hasDraft = input(false);
  /** Dernier enregistrement sans réponse utilisable : « Non enregistré » et « Réessayer ». */
  readonly failed = input(false);
  /** « Enregistré à 14:32 » ; null sans heure connue. */
  readonly savedLabel = input<string | null>(null);

  readonly removed = output<void>();
  readonly pdf = output<void>();
  /** « Émettre la facture », avec le bouton (le focus y revient à la fermeture du dialogue). */
  readonly issued = output<HTMLElement>();
  readonly retried = output<void>();

  protected readonly backLabel = $localize`:Bouton de retour de l'éditeur de facture vers la liste@@billing.editor.back:Retour aux factures`;
}
