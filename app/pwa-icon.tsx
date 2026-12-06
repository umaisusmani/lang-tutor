import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { activeLanguage } from '@/lib/languages';

/**
 * The app icon: the same flat yellow "S" as the in-app logo tile, drawn in the
 * condensed Bricolage display cut (see assets/fonts/README.md for why that is a
 * baked single-glyph TTF).
 *
 * Three shapes, because three platforms treat the canvas differently:
 *  - 'any'       the rounded tile, for browser tabs and desktop installs that
 *                show the PNG as-is (transparent corners).
 *  - 'maskable'  full-bleed yellow with the S inside the central safe zone, so
 *                Android can crop it to a circle, squircle or teardrop without
 *                clipping the letter. The old icon reused the 'any' artwork
 *                here, so a circular crop cut off the tile's border.
 *  - 'apple'     full-bleed too: iOS applies its own rounded mask.
 */
export type PwaIconVariant = 'any' | 'maskable' | 'apple';

let fontData: Promise<Buffer> | undefined;
function glyphFont() {
  fontData ??= readFile(join(process.cwd(), 'assets/fonts/BricolageGrotesque-Condensed-ExtraBold-S.ttf'));
  return fontData;
}

export async function pwaIcon(size: number, variant: PwaIconVariant = 'any') {
  const { background, ink } = activeLanguage.pwaIconColors;
  // The S is ~0.56 of the icon tall for the tile, a touch smaller for the
  // maskable so its corners stay inside the 80% safe circle.
  const fontSize = size * (variant === 'maskable' ? 0.68 : 0.8);
  return new ImageResponse(
    <div style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background,
      borderRadius: variant === 'any' ? size * 0.22 : 0,
      color: ink,
      fontFamily: 'Bricolage',
      fontSize,
      lineHeight: 1,
    }}>S</div>,
    {
      width: size,
      height: size,
      fonts: [{ name: 'Bricolage', data: await glyphFont(), weight: 800, style: 'normal' }],
    },
  );
}
