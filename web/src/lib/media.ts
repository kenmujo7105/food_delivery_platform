const CURATED_IMAGES: Record<string, { url: string; fallbackBg: string }> = {
  'pho.jpg': {
    url: 'https://images.unsplash.com/photo-1582878826629-29b7ad1cdc43?auto=format&fit=crop&w=900&q=80',
    fallbackBg: '#FEF3C7',
  },
  'com-tam.jpg': {
    url: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=900&q=80',
    fallbackBg: '#FFEDD5',
  },
  'banh-mi.jpg': {
    url: 'https://images.unsplash.com/photo-1600454309261-3dc9b7597637?auto=format&fit=crop&w=900&q=80',
    fallbackBg: '#FEF9C3',
  },
  'sushi.jpg': {
    url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=900&q=80',
    fallbackBg: '#FCE7F3',
  },
  'pizza.jpg': {
    url: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=80',
    fallbackBg: '#FEE2E2',
  },
  'tra-sua.jpg': {
    url: 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=900&q=80',
    fallbackBg: '#EDE9FE',
  },
};

export const FALLBACK_FOOD_IMAGE =
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80';

export function resolveRestaurantMedia(imageUrl?: string, name?: string) {
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    return { url: imageUrl, fallbackBg: '#FFF1EE' };
  }
  const fileName = imageUrl?.split('/').pop()?.toLowerCase() || '';
  if (CURATED_IMAGES[fileName]) {
    return CURATED_IMAGES[fileName];
  }
  const lower = (name || '').toLowerCase();
  if (lower.includes('phở') || lower.includes('bún')) return CURATED_IMAGES['pho.jpg'];
  if (lower.includes('cơm')) return CURATED_IMAGES['com-tam.jpg'];
  if (lower.includes('bánh mì')) return CURATED_IMAGES['banh-mi.jpg'];
  if (lower.includes('sushi') || lower.includes('nhật')) return CURATED_IMAGES['sushi.jpg'];
  if (lower.includes('pizza') || lower.includes('mỳ ý')) return CURATED_IMAGES['pizza.jpg'];
  if (lower.includes('trà') || lower.includes('matcha')) return CURATED_IMAGES['tra-sua.jpg'];

  return {
    url: FALLBACK_FOOD_IMAGE,
    fallbackBg: '#FFF1EE',
  };
}
