import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, type LucideProps } from 'lucide-react';

/*
 * Direction-aware icons for this RTL app. Hebrew reads right to left, so:
 *   forward (next, open, continue, drill into a row) points LEFT
 *   back (previous, return) points RIGHT
 * Use these instead of picking Left/Right by hand or mirroring with CSS.
 * `data-dir` lets tests check that each arrow points the right way.
 */
export function ChevronForward(props: LucideProps) {
  return <ChevronLeft data-dir="forward" {...props} />;
}
export function ChevronBack(props: LucideProps) {
  return <ChevronRight data-dir="back" {...props} />;
}
export function ArrowForward(props: LucideProps) {
  return <ArrowLeft data-dir="forward" {...props} />;
}
export function ArrowBack(props: LucideProps) {
  return <ArrowRight data-dir="back" {...props} />;
}
