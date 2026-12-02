import { STORE } from "@/lib/constants";

interface GoogleMapEmbedProps {
  url: string;
  compact?: boolean;
}

export function GoogleMapEmbed({ url, compact = false }: GoogleMapEmbedProps) {
  if (!url) return null;

  const label = `門市地圖：${STORE.address.zh}`;

  return (
    <div className={compact ? "overflow-hidden rounded-xl border border-white/20" : "overflow-hidden rounded-xl border border-border"}>
      <iframe
        src={url}
        title={label}
        aria-label={label}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className={compact ? "h-[220px] w-full" : "h-[360px] w-full"}
      />
    </div>
  );
}
