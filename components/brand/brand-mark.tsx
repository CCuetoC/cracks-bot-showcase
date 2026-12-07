import Image from "next/image";

export type BrandMarkVariant = "avatar" | "compact" | "favicon" | "mark";

const sources: Record<BrandMarkVariant, string> = {
  avatar: "/brand/cracks-bot-avatar.svg",
  compact: "/brand/cracks-bot-compact.svg",
  favicon: "/brand/cracks-bot-favicon.svg",
  mark: "/brand/cracks-bot-mark.svg",
};

type BrandMarkProps = {
  variant?: BrandMarkVariant;
  size: number;
  alt?: string;
  className?: string;
};

export function BrandMark({
  variant = "avatar",
  size,
  alt = "",
  className,
}: BrandMarkProps) {
  return (
    <Image
      src={sources[variant]}
      alt={alt}
      width={size}
      height={size}
      className={className}
      unoptimized
      aria-hidden={alt ? undefined : true}
    />
  );
}
