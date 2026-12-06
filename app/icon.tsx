import { pwaIcon } from '@/app/pwa-icon';

export const size = { width: 192, height: 192 };
export const contentType = 'image/png';

export default function Icon() {
  return pwaIcon(size.width, 'any');
}
