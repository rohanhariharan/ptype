import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

/** One stroke weight for every UI icon, per the brand kit: 24px grid, round
 *  caps, 1.7px stroke. Brand marks, Pip and file-type logos stay custom. */
export default function Icon({
  icon,
  size = 18,
  className,
  strokeWidth = 1.7,
}: {
  icon: IconSvgElement;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      color="currentColor"
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden="true"
    />
  );
}
