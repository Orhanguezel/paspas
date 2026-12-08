import type { Product } from '@/lib/promats/api';
import PromatsProductCarouselClient, { type CarouselItem } from './PromatsProductCarouselClient';

type Props = {
  locale: string;
  products: Product[];
  excludeId?: number;
  settings: Record<string, string>;
};

export default function PromatsProductCarousel({ locale, products, excludeId, settings }: Props) {
  const arrowLeft = settings.product_carousel_arrow_left;
  const arrowRight = settings.product_carousel_arrow_right;
  if (!arrowLeft || !arrowRight) return null;

  const items: CarouselItem[] = products
    .filter((product) => product.id !== excludeId)
    .map(({ id, name, slug, sections }) => ({ id, name, slug, image: sections.detailImage }));
  if (!items.length) return null;

  return <PromatsProductCarouselClient locale={locale} items={items} arrowLeft={arrowLeft} arrowRight={arrowRight} />;
}
