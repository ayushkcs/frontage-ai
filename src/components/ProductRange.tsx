/** The client's range, shown with their own photography. */
import { CATALOGUE } from '@/config/catalogue';

export function ProductRange() {
  return (
    <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
      {CATALOGUE.map((product) => (
        <figure
          key={product.id}
          className="overflow-hidden rounded-xl border sm:rounded-2xl border-line bg-surface shadow-card"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.photo}
            alt={product.name}
            className="aspect-[4/5] w-full object-cover object-bottom"
          />
          <figcaption className="px-2.5 py-2.5 sm:px-4 sm:py-3.5">
            <p className="text-[12px] font-medium text-fg sm:text-[14px]">{product.name}</p>
            <p className="mt-0.5 hidden text-[13px] text-fg-3 sm:block">{product.material}</p>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
