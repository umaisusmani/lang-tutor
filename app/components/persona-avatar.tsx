import type { PersonaProfile } from '@/lib/personas';

/**
 * The persona's round avatar, or their initial when the row has no image.
 *
 * A plain <img>, not next/image: avatars are small fixed files from /public,
 * so there is nothing worth optimizing per request.
 *
 * alt="" is correct only because every current caller shows persona.name as
 * adjacent text -- the image is decorative in context. A future standalone
 * usage (no visible name nearby) would need a real alt instead.
 */
export function PersonaAvatar({
  persona,
  size = 32,
  className,
}: {
  persona: PersonaProfile;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  // The initial grows with the circle it sits in.
  const initialStyle = { ...style, fontSize: Math.round(size * 0.42) };

  if (!persona.avatar_url) {
    return (
      <span
        aria-hidden
        style={initialStyle}
        className={`border-hair bg-yellow text-on-bright flex flex-none items-center justify-center rounded-full border font-extrabold ${className ?? ''}`}
      >
        {persona.name.charAt(0)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- see above
    <img
      src={persona.avatar_url}
      alt=""
      width={size}
      height={size}
      style={style}
      className={`border-hair bg-yellow flex-none rounded-full border object-cover ${className ?? ''}`}
    />
  );
}
