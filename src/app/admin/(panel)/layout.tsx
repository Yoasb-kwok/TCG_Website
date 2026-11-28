import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { MERCHANT_SHELL_CLASS, MERCHANT_WALLPAPER_CLASS } from "@/lib/merchant-chrome";
import { TaxonomyProvider } from "@/providers/taxonomy-provider";

export default function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <TaxonomyProvider>
      <div className={MERCHANT_SHELL_CLASS}>
        <div className={MERCHANT_WALLPAPER_CLASS} aria-hidden />
        <AdminSidebar />
        <div className="relative z-10 min-w-0 flex-1 overflow-auto">{children}</div>
      </div>
    </TaxonomyProvider>
  );
}
