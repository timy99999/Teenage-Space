/** Uploaded photos served at the size of the screen, through Vercel's image optimiser.
 *  Allowed widths and the source are listed in vercel.json under `images`. */

const WIDTHS = [256, 384, 640, 1080];
const UPLOADS = '.supabase.co/storage/v1/object/public/posts/';

/** `srcSet` for one of our uploads, or undefined to use the address as it is: previews,
 *  outside links, and local development, where there is no optimiser. */
export function sizedSrcSet(src: string): string | undefined {
  if (!import.meta.env.PROD || window.location.hostname === 'localhost' || !src.includes(UPLOADS)) return undefined;
  return WIDTHS.map((w) => `/_vercel/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${w}w`).join(', ');
}
