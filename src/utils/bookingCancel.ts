import type { ShipERPDatabase } from '../types/erp';

/** What cancelling a booking does: the open B/Ls it cancels, the unpaid invoices it leaves, and whether an issued B/L blocks it. */
export function bookingCancelImpact(db: ShipERPDatabase, bookingId: string) {
  const bls = (db.bls || []).filter((b) => b.booking_id === bookingId);
  return {
    blocked: bls.filter((b) => b.status === 'issued' || b.status === 'released').map((b) => b.no),
    openBls: bls.filter((b) => b.status === 'draft' || b.status === 'approved').map((b) => b.no),
    unpaid: (db.invoices || []).filter((i) => i.booking_id === bookingId && i.status === 'unpaid').map((i) => i.no),
  };
}

/** Cancels the booking's draft / approved B/Ls with it (mutates d.bls). */
export function cancelBookingBls(d: ShipERPDatabase, bookingId: string): void {
  d.bls = (d.bls || []).map((b) =>
    b.booking_id === bookingId && (b.status === 'draft' || b.status === 'approved') ? { ...b, status: 'cancelled' as const } : b,
  );
}

/** An unpaid invoice of a cancelled booking: credit it if the client isn't charged. */
export function needsCreditNote(db: ShipERPDatabase, inv: { booking_id: string | null; status: string }): boolean {
  if (!inv.booking_id || inv.status !== 'unpaid') return false;
  return db.bookings.find((b) => b.id === inv.booking_id)?.status === 'cancelled';
}
