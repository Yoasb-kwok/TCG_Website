import {
  CatalogProductCard,
  CatalogProductRow,
} from "@/components/marketplace/catalog-product-card";
import type { SingleGroup } from "@/lib/single-groups";
import type { ProductWithVariants } from "@/lib/types";

export function SingleGroupList({
  groups,
  view,
}: {
  groups: SingleGroup<ProductWithVariants>[];
  view: "grid" | "list";
}) {
  return (
    <div className="flex flex-col gap-10" data-single-groups="moon-road">
      {groups.map((group, index) => (
        <section key={`${group.key}-${index}`} className="flex flex-col gap-4">
          <h2
            className="text-[22px] font-medium leading-[1.35] text-trtcg-ink sm:text-[24px]"
            data-single-group={group.heading}
          >
            {group.heading}
          </h2>
          {view === "list" ? (
            <div className="flex flex-col gap-2">
              {group.products.map((product) => (
                <CatalogProductRow key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {group.products.map((product) => (
                <CatalogProductCard key={product.id} product={product} compact />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
