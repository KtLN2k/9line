import { createContext, type HTMLAttributes, type Ref, useContext } from 'react';

/**
 * Heading levels inside a business page. The public page starts at h1; an embedded copy (the
 * landing-page phone, the editor preview) shifts every level down so it fits the host page outline.
 */
export const HeadingOffset = createContext(0);

type Props = HTMLAttributes<HTMLHeadingElement> & { level: 1 | 2 | 3 | 4; ref?: Ref<HTMLHeadingElement> };

export function Heading({ level, ...props }: Props) {
  const offset = useContext(HeadingOffset);
  const Tag = `h${Math.min(6, level + offset)}` as 'h1';
  return <Tag {...props} />;
}
