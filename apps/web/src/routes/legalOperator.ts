/**
 * Who runs 9line, as the legal pages show it. Fill these in before launch.
 * While any of them is missing, or `reviewed` is false, the legal pages keep their "draft" notice.
 */
export interface Operator {
  /** The legal name people deal with: a person, a licensed dealer or a company. */
  name: string | null;
  /** Where privacy and accessibility requests can go besides the contact form. */
  contactEmail: string | null;
  /** The accessibility coordinator named in the accessibility statement. */
  accessibilityCoordinator: { name?: string; email: string; phone?: string } | null;
  /** Set to true only once the operator has had the wording reviewed and accepts it as final. */
  reviewed: boolean;
  /** When the legal pages last changed, as YYYY-MM-DD. */
  updatedOn: string | null;
}

export const OPERATOR: Operator = {
  name: '9line',
  contactEmail: 'contact@9line.co.il',
  accessibilityCoordinator: { email: 'contact@9line.co.il' },
  reviewed: true,
  updatedOn: '2026-12-12',
};

export function legalPagesFinal(o: Operator = OPERATOR): boolean {
  return Boolean(o.name && o.contactEmail && o.accessibilityCoordinator && o.reviewed);
}

/** 2026-12-12 → 12.12.2026, as dates read in Israel. */
export function formatUpdatedOn(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}.${y}`;
}
