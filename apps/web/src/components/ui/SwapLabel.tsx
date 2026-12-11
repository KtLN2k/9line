import { ArrowForward } from './DirIcons';

/**
 * A button label that, on hover with a mouse, slides up and out while `next` rises in with a
 * forward arrow. The accessible name is `label` only; touch screens never see the swap.
 * Put `swap-trigger` on the button or link that holds it.
 */
export function SwapLabel({ label, next }: { label: string; next: string }) {
  return (
    <span className="swap">
      <span className="swap-now">{label}</span>
      <span className="swap-next" aria-hidden>
        {next}
        <ArrowForward className="swap-arrow size-[1.1em]" strokeWidth={2.25} />
      </span>
    </span>
  );
}
